import { screenToWorld, type Vector } from "./model.js";

export interface CombatIntent {
  aim: Vector;
  fire: boolean;
  look: Vector | null;
  interact: boolean;
}

export const defaultAim = screenToWorld({ x: 1, y: 0 });

type Action = "fire" | "look" | "interact";
const actions = { Space: "fire", KeyE: "interact" } as const;

interface ActionPointer {
  id: number;
  mask: number;
  target: HTMLElement;
  origin: Vector;
}

export class CombatInput {
  private enabled = false;
  private readonly pointers: Partial<Record<Action, ActionPointer>> = {};
  private readonly keyboard = { fire: false, interact: false };
  private aim: Vector = defaultAim;
  private lookAim: Vector = defaultAim;
  private previous: CombatIntent = { aim: defaultAim, fire: false, look: null, interact: false };

  constructor(
    private readonly surface: HTMLCanvasElement,
    private readonly buttons: Record<Action, HTMLButtonElement>,
    private readonly onChange: (intent: CombatIntent) => void,
  ) {
    for (const action of ["fire", "look", "interact"] as const) {
      buttons[action].addEventListener("pointerdown", (event) => {
        if (event.button === 0) this.press(action, buttons[action], event, true);
      });
    }
    surface.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "mouse") return;
      if (event.button === 0) this.press("fire", surface, event, false);
      if (event.button === 2) this.press("look", surface, event, false);
    });
    surface.addEventListener("contextmenu", (event) => {
      if (this.enabled && !buttons.look.disabled) event.preventDefault();
    });
    window.addEventListener("pointermove", (event) => {
      for (const action of ["fire", "look", "interact"] as const) {
        const pointer = this.pointers[action];
        if (pointer?.id !== event.pointerId) continue;
        if (event.pointerType === "mouse" && !(event.buttons & pointer.mask)) {
          this.release(action);
        } else if (action !== "interact") {
          this.point(action, event, pointer.origin);
        }
      }
      if (event.target === surface && this.keyboard.fire && !this.pointers.fire) {
        this.point("fire", event, this.center());
      }
      this.publish();
    });
    window.addEventListener("pointerup", (event) => this.releaseEvent(event));
    window.addEventListener("pointercancel", (event) => this.releaseEvent(event));
    window.addEventListener("lostpointercapture", (event) => this.releaseEvent(event as PointerEvent));

    window.addEventListener("keydown", (event) => {
      const action = Object.prototype.hasOwnProperty.call(actions, event.code)
        ? actions[event.code as keyof typeof actions] : undefined;
      if (!this.enabled || !action || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      this.keyboard[action] = true;
      this.publish();
    });
    window.addEventListener("keyup", (event) => {
      const action = Object.prototype.hasOwnProperty.call(actions, event.code)
        ? actions[event.code as keyof typeof actions] : undefined;
      if (!action || !this.keyboard[action]) return;
      this.keyboard[action] = false;
      this.publish();
    });
    window.addEventListener("blur", () => this.reset());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.reset();
    });
  }

  setEnabled(enabled: boolean, observation = !this.buttons.look.hidden): void {
    this.buttons.look.hidden = !observation;
    this.buttons.look.disabled = !enabled || !observation;
    this.buttons.fire.disabled = this.buttons.interact.disabled = !enabled;
    if (!observation) this.release("look");
    if (this.enabled && !enabled) this.reset();
    this.enabled = enabled;
  }

  face(direction: Vector): void {
    const length = Math.hypot(direction.x, direction.y);
    if (length === 0 || this.previous.fire || this.previous.look) return;
    this.aim = { x: direction.x / length, y: direction.y / length };
  }

  private center(): Vector {
    const bounds = this.surface.getBoundingClientRect();
    return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
  }

  private press(action: Action, target: HTMLElement, event: PointerEvent, relative: boolean): void {
    if (!this.enabled || this.buttons[action].disabled || this.pointers[action]) return;
    event.preventDefault();
    const origin = relative ? { x: event.clientX, y: event.clientY } : this.center();
    if (action === "look") this.lookAim = this.aim;
    this.pointers[action] = { id: event.pointerId, mask: event.button === 2 ? 2 : 1, target, origin };
    target.setPointerCapture(event.pointerId);
    if (!relative && action !== "interact") this.point(action, event, origin);
    this.publish();
  }

  private point(action: "look" | "fire", event: PointerEvent, origin: Vector): void {
    const x = event.clientX - origin.x;
    const y = event.clientY - origin.y;
    const distance = Math.hypot(x, y);
    if (distance < 6) return;
    const direction = screenToWorld({ x: x / distance, y: y / distance });
    if (action === "look") this.lookAim = direction;
    else this.aim = direction;
  }

  private releaseEvent(event: PointerEvent): void {
    for (const action of ["fire", "look", "interact"] as const) {
      const pointer = this.pointers[action];
      if (pointer?.id === event.pointerId &&
          (event.type !== "pointerup" || !(event.buttons & pointer.mask))) this.release(action);
    }
    this.publish();
  }

  private release(action: Action): void {
    const pointer = this.pointers[action];
    if (!pointer) return;
    delete this.pointers[action];
    if (action === "look" && !this.previous.fire) this.aim = this.lookAim;
    if (pointer.target.hasPointerCapture(pointer.id) &&
        !Object.values(this.pointers).some((other) => other.id === pointer.id && other.target === pointer.target)) {
      pointer.target.releasePointerCapture(pointer.id);
    }
  }

  private reset(): void {
    this.release("fire");
    this.release("look");
    this.release("interact");
    this.keyboard.fire = this.keyboard.interact = false;
    this.aim = defaultAim;
    this.publish();
  }

  private publish(): void {
    const fire = Boolean(this.pointers.fire || this.keyboard.fire);
    const interact = Boolean(this.pointers.interact || this.keyboard.interact);
    const look = this.pointers.look ? this.lookAim : null;
    if (fire === this.previous.fire && interact === this.previous.interact && look === this.previous.look &&
        this.aim.x === this.previous.aim.x && this.aim.y === this.previous.aim.y) return;

    this.buttons.fire.dataset.active = String(fire);
    this.buttons.look.dataset.active = String(Boolean(look));
    this.buttons.interact.dataset.active = String(interact);
    this.previous = { aim: this.aim, fire, look, interact };
    this.onChange(this.previous);
  }
}
