import { screenToWorld, type Vector } from "./model.js";

const keys: Readonly<Record<string, Vector>> = {
  KeyA: { x: -1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  KeyW: { x: 0, y: -1 },
  ArrowUp: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: 1 },
};

export class MovementInput {
  private enabled = false;
  private readonly pressed = new Set<string>();
  private pointerId: number | null = null;
  private pointerDirection: Vector = { x: 0, y: 0 };
  private direction: Vector = { x: 0, y: 0 };

  constructor(
    private readonly base: HTMLElement,
    private readonly thumb: HTMLElement,
    private readonly onChange: (direction: Vector) => void,
  ) {
    base.addEventListener("pointerdown", (event) => {
      if (!this.enabled || this.pointerId !== null || event.button !== 0) return;
      this.pointerId = event.pointerId;
      base.setPointerCapture(event.pointerId);
      this.updatePointer(event);
    });
    base.addEventListener("pointermove", (event) => {
      if (event.pointerId === this.pointerId) this.updatePointer(event);
    });
    const endPointer = (event: PointerEvent) => {
      if (event.pointerId !== this.pointerId) return;
      this.resetPointer();
      this.publish();
    };
    base.addEventListener("pointerup", endPointer);
    base.addEventListener("pointercancel", endPointer);
    base.addEventListener("lostpointercapture", endPointer);

    window.addEventListener("keydown", (event) => {
      if (!this.enabled || !Object.prototype.hasOwnProperty.call(keys, event.code) || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      this.pressed.add(event.code);
      this.publish();
    });
    window.addEventListener("keyup", (event) => {
      if (this.pressed.delete(event.code)) this.publish();
    });
    window.addEventListener("blur", () => this.reset());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.reset();
    });
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) this.reset();
  }

  private resetPointer(): void {
    const id = this.pointerId;
    this.pointerId = null;
    this.pointerDirection = { x: 0, y: 0 };
    this.thumb.style.transform = "";
    if (id !== null && this.base.hasPointerCapture(id)) this.base.releasePointerCapture(id);
  }

  private reset(): void {
    this.pressed.clear();
    this.resetPointer();
    this.publish();
  }

  private updatePointer(event: PointerEvent): void {
    const box = this.base.getBoundingClientRect();
    const radius = Math.min(box.width, box.height) * 0.34;
    const x = event.clientX - box.left - box.width / 2;
    const y = event.clientY - box.top - box.height / 2;
    const distance = Math.hypot(x, y);
    const displacement = distance === 0 ? 0 : Math.min(radius / distance, 1);
    this.thumb.style.transform = "translate(" + x * displacement + "px," + y * displacement + "px)";

    const fraction = Math.min(1, distance / radius);
    const deadZone = 0.15;
    const strength = fraction > deadZone ? (fraction - deadZone) / (1 - deadZone) / distance : 0;
    this.pointerDirection = { x: x * strength, y: y * strength };
    this.publish();
  }

  private publish(): void {
    const direction = screenToWorld(this.pointerId === null ? this.keyboardDirection() : this.pointerDirection);
    if (direction.x === this.direction.x && direction.y === this.direction.y) return;
    this.direction = direction;
    this.onChange(direction);
  }

  private keyboardDirection(): Vector {
    let x = 0;
    let y = 0;
    for (const code of this.pressed) {
      x += keys[code].x;
      y += keys[code].y;
    }
    x = Math.sign(x);
    y = Math.sign(y);
    const length = Math.max(1, Math.hypot(x, y));
    return { x: x / length, y: y / length };
  }
}
