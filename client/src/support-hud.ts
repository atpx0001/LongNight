import type { CatalogSkill, SkillBlock, SupportKind, SupportObject } from "./protocol.js";
import { icons, paintDisc, setIcon } from "./pixel-ui.js";
import { element, onPress, text } from "./view.js";

export const supportNames: Record<SupportKind, string> = {
  ammo_crate: "弹药箱",
  supply_crate: "战地物资箱",
};

export const supportBlockLabels: Record<SkillBlock, string> = {
  no_heal_target: "范围内无伤员",
  voucher_capacity: "队伍券已满",
  max_active: "部署物仍在场",
  downed: "已倒地",
  offline: "连接中断",
  invalid_position: "此处无法部署",
};

/** The same reasons, short enough to read on the round key. */
export const supportBlockShort: Record<SkillBlock, string> = {
  no_heal_target: "无伤员",
  voucher_capacity: "券已满",
  max_active: "在场",
  downed: "",
  offline: "",
  invalid_position: "放不下",
};

export type SupportIcon = SupportKind | "heal" | "slow_field";

const effectIcons: Readonly<Record<string, SupportIcon>> = {
  fieldHeal: "heal",
  deploySlowDevice: "slow_field",
  deployAmmoCrate: "ammo_crate",
  deploySupplyCrate: "supply_crate",
};

export function supportIcon(skill: CatalogSkill | undefined): SupportIcon | undefined {
  return skill && Object.prototype.hasOwnProperty.call(effectIcons, skill.effectType)
    ? effectIcons[skill.effectType] : undefined;
}

export function supportRange(skill: CatalogSkill | undefined): number | undefined {
  const icon = supportIcon(skill);
  const params = skill?.params;
  const radius = icon === "heal" ? params?.range : icon === "slow_field" ? params?.radius : params?.pickupRange;
  return typeof radius === "number" && radius > 0 ? radius : undefined;
}

export function supportObjectStatus(object: SupportObject, elapsedMs: number): string {
  if (object.state === "claimed") return "已领取";
  if (object.state === "available") return "可领取";
  if (object.waitingReason === "voucher_capacity") return "等待券位";
  const wait = (object.availableAtMs - elapsedMs) / 1000;
  return wait > 0 ? "等待落地 " + wait.toFixed(1) + " 秒" : "等待落地";
}

export interface SupportAction {
  id: string;
  name: string;
  /** Full state, for the tooltip and screen readers. */
  detail: string;
  /** Shown on the key while it cannot be used and is not cooling down. */
  short: string;
  enabled: boolean;
  icon?: SupportIcon;
  remainingMs: number;
  cooldownMs: number;
  uses?: { left: number; total: number };
}

const keys = ["KeyQ", "KeyR"] as const;
const diameter = 54;

export class SupportHud {
  private readonly panel = element("support-actions");
  private readonly team = element("team-supplies");
  private readonly tickets = element("team-voucher-count");
  private readonly buttons = new Map<string, {
    button: HTMLButtonElement;
    face: HTMLCanvasElement;
    icon: HTMLElement;
    status: HTMLElement;
    uses: HTMLElement;
    key: HTMLElement;
  }>();
  private actions: readonly SupportAction[] = [];

  constructor(private readonly activate: (id: string) => void, private readonly preview: (id?: string) => void) {
    setIcon(element("voucher-icon"), icons.voucher);
    window.addEventListener("keydown", (event) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
          (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable='true']"))) return;
      const index = keys.findIndex((key) => event.code === key);
      const action = this.actions[index];
      if (!action?.enabled) return;
      event.preventDefault();
      this.activate(action.id);
    });
  }

  show(actions: readonly SupportAction[]): void {
    this.actions = actions;
    this.panel.hidden = !actions.length;
    for (const [id, { button }] of this.buttons) {
      if (actions.some((action) => action.id === id)) continue;
      button.remove();
      this.buttons.delete(id);
    }

    actions.forEach((action, index) => {
      let field = this.buttons.get(action.id);
      if (!field) {
        const button = document.createElement("button");
        const face = document.createElement("canvas");
        const icon = document.createElement("i");
        const status = document.createElement("b");
        const uses = document.createElement("span");
        const key = document.createElement("kbd");
        button.type = "button";
        button.className = "key key-skill";
        button.dataset.skillId = action.id;
        uses.className = "uses";
        for (const node of [face, status, uses, key]) node.setAttribute("aria-hidden", "true");
        button.append(face, icon, status, uses, key);
        onPress(button, () => this.activate(action.id));
        button.addEventListener("pointerenter", () => this.preview(action.id));
        button.addEventListener("pointerleave", () => this.preview());
        button.addEventListener("focus", () => this.preview(action.id));
        button.addEventListener("blur", () => this.preview());
        field = { button, face, icon, status, uses, key };
        this.buttons.set(action.id, field);
      }
      if (this.panel.children[index] !== field.button) {
        this.panel.insertBefore(field.button, this.panel.children[index] ?? null);
      }

      const { button, face, icon, status, uses } = field;
      const cooling = action.remainingMs > 0;
      const left = cooling ? action.remainingMs / Math.max(action.cooldownMs, action.remainingMs) : 0;
      button.disabled = !action.enabled;
      button.dataset.state = action.enabled ? "ready" : cooling ? "cooldown" : "unavailable";
      button.title = action.name + " · " + action.detail;
      button.setAttribute("aria-label", action.name + "，" + action.detail);
      paintDisc(face, diameter, {
        fill: "#12303a", top: "#1b4a50", rim: action.enabled ? "#6fe8cb" : "#6f8ca3",
        ring: 1 - left, shade: left, alpha: .9,
      });
      if (action.icon) setIcon(icon, icons[action.icon]);
      status.classList.toggle("count", cooling);
      text(status, cooling ? String(Math.ceil(action.remainingMs / 1000)) :
        action.short || (action.icon ? "" : action.name.slice(0, 2)));

      const total = action.uses?.total ?? 0;
      if (uses.children.length !== total) {
        uses.replaceChildren(...Array.from({ length: total }, () => document.createElement("i")));
      }
      [...uses.children].forEach((mark, i) => mark.classList.toggle("on", i < (action.uses?.left ?? 0)));

      const key = keys[index]?.slice(3) ?? "";
      if (key) button.setAttribute("aria-keyshortcuts", key);
      else button.removeAttribute("aria-keyshortcuts");
      field.key.hidden = !key;
      text(field.key, key);
    });
  }

  showTickets(tickets?: number, cap?: number): void {
    this.team.hidden = tickets === undefined;
    text(this.tickets, tickets === undefined ? "" : tickets + (cap ? "/" + cap : ""));
  }

  clear(): void {
    this.show([]);
    this.showTickets();
    this.preview();
  }
}
