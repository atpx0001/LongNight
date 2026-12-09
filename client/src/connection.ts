import { defaultAim, type CombatIntent } from "./combat-input.js";
import type { BotInput } from "../../shared/bots/index.mjs";
import type { Vector } from "./model.js";
import { readServerMessage, type RoomCommand, type ServerMessage } from "./protocol.js";

export type ConnectionState = "closed" | "connecting" | "open";

export function serverUrl(address: string): string {
  const url = new URL(address);
  if ((url.protocol !== "ws:" && url.protocol !== "wss:") || url.hash || url.username || url.password) {
    throw new Error("请输入有效的 WebSocket 地址。");
  }
  return url.href;
}

export class GameConnection {
  private socket: WebSocket | null = null;
  private requestNumber = 0;
  private readonly requestPrefix = Array.from(crypto.getRandomValues(new Uint32Array(2)),
    (part) => part.toString(36)).join("-");
  private inputEnabled = false;
  private movement: Vector = { x: 0, y: 0 };
  private combat: CombatIntent = { aim: defaultAim, fire: false, look: null, interact: false };
  private inputTimer: number | null = null;
  private closing = false;
  address = "";

  constructor(
    private readonly onState: (state: ConnectionState, notice?: string) => void,
    private readonly onMessage: (message: ServerMessage) => void,
    private readonly onInvalidMessage: () => void,
  ) {}

  connect(address: string): void {
    if (this.socket) return;
    this.address = serverUrl(address);
    const socket = new WebSocket(this.address);
    this.socket = socket;
    this.onState("connecting");
    const timeout = window.setTimeout(() => {
      if (socket.readyState === WebSocket.CONNECTING) socket.close();
    }, 8000);

    socket.addEventListener("open", () => {
      window.clearTimeout(timeout);
      this.onState("open");
    });
    socket.addEventListener("message", (event) => {
      const message = readServerMessage(event.data);
      if (message) this.onMessage(message);
      else this.onInvalidMessage();
    });
    socket.addEventListener("close", () => {
      window.clearTimeout(timeout);
      this.enableInput(false);
      this.socket = null;
      const notice = this.closing ? undefined : "连接已断开，请确认服务器地址后重连。";
      this.closing = false;
      this.onState("closed", notice);
    });
  }

  disconnect(): void {
    if (!this.socket) return;
    this.closing = true;
    this.socket.close();
  }

  request(command: RoomCommand): string | null {
    if (this.socket?.readyState !== WebSocket.OPEN) return null;
    const number = ++this.requestNumber;
    // Allocation and skill request IDs remain reserved across refresh and resume.
    const resumable = command.type === "player.allocate" || command.type === "player.useSkill";
    const requestId = resumable ? this.requestPrefix + "-" + number : "c" + number;
    this.send({ ...command, requestId });
    return requestId;
  }

  enableInput(enabled: boolean): void {
    if (this.inputEnabled === enabled) return;
    this.inputEnabled = enabled;
    if (!enabled) {
      this.movement = { x: 0, y: 0 };
      this.combat = { aim: defaultAim, fire: false, look: null, interact: false };
      this.updateHeartbeat();
    }
  }

  setMovement(direction: Vector): void {
    if (!this.inputEnabled) return;
    const wasMoving = this.moving();
    this.movement = direction;
    if (this.moving() !== wasMoving) this.sendMovement();
    this.updateHeartbeat();
  }

  sendBotInput(input: BotInput): void {
    if (this.inputEnabled) this.send(input);
  }

  setCombat(intent: CombatIntent): void {
    if (!this.inputEnabled) return;
    const { fire, look, interact } = this.combat;
    this.combat = intent;
    if (fire !== intent.fire) this.sendFire();
    if (Boolean(look) !== Boolean(intent.look)) this.sendLook();
    if (interact !== intent.interact) this.send({ type: "player.interact", held: intent.interact });
    this.updateHeartbeat();
  }

  private moving(): boolean {
    return this.movement.x !== 0 || this.movement.y !== 0;
  }

  private updateHeartbeat(): void {
    const active = this.moving() || this.combat.fire || this.combat.look || this.combat.interact;
    if (active && this.inputTimer === null) {
      this.inputTimer = window.setInterval(() => {
        if (this.moving()) this.sendMovement();
        if (this.combat.fire) this.sendFire();
        if (this.combat.look) this.sendLook();
        if (this.combat.interact) this.send({ type: "player.interact", held: true });
      }, 100);
    } else if (!active && this.inputTimer !== null) {
      window.clearInterval(this.inputTimer);
      this.inputTimer = null;
    }
  }

  private sendMovement(): void {
    const { x: dx, y: dy } = this.movement;
    this.send({ type: "player.move", dx, dy });
  }

  private sendFire(): void {
    const { x: dx, y: dy } = this.combat.aim;
    this.send(this.combat.fire
      ? { type: "player.fire", held: true, dx, dy }
      : { type: "player.fire", held: false });
  }

  private sendLook(): void {
    const look = this.combat.look;
    this.send(look
      ? { type: "player.look", held: true, dx: look.x, dy: look.y }
      : { type: "player.look", held: false });
  }

  private send(message: object): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }
}
