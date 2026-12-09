import type { CatalogSkill, SkillBlock, SupportKind, SupportObject } from "./protocol.js";
import { element, text } from "./view.js";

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
  detail: string;
  state: "ready" | "pending" | "deployed" | "cooldown" | "claimed" | "unavailable";
  enabled: boolean;
  icon?: SupportIcon;
}

const keys = ["KeyQ", "KeyR"] as const;

export class SupportHud {
  private readonly panel = element("support-actions");
  private readonly team = element("team-supplies");
  private readonly tickets = element("team-voucher-count");
  private readonly buttons = new Map<string, {
    button: HTMLButtonElement;
    name: HTMLSpanElement;
    icon: HTMLSpanElement;
    status: HTMLSpanElement;
    key: HTMLElement;
  }>();
  private actions: readonly SupportAction[] = [];

  constructor(private readonly activate: (id: string) => void, private readonly preview: (id?: string) => void) {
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
        button.type = "button";
        button.className = "support-action";
        button.dataset.skillId = action.id;
        const title = document.createElement("span");
        title.className = "support-action-title";
        const icon = document.createElement("span");
        icon.className = "support-icon";
        icon.setAttribute("aria-hidden", "true");
        const name = document.createElement("span");
        name.className = "support-name";
        const key = document.createElement("kbd");
        key.className = "support-hotkey";
        key.setAttribute("aria-hidden", "true");
        title.append(icon, name, key);
        const status = document.createElement("span");
        status.className = "support-status";
        button.append(title, status);
        button.addEventListener("click", () => this.activate(action.id));
        button.addEventListener("pointerenter", () => this.preview(action.id));
        button.addEventListener("pointerleave", () => this.preview());
        button.addEventListener("focus", () => this.preview(action.id));
        button.addEventListener("blur", () => this.preview());
        field = { button, name, icon, status, key };
        this.buttons.set(action.id, field);
      }
      if (this.panel.children[index] !== field.button) {
        this.panel.insertBefore(field.button, this.panel.children[index] ?? null);
      }
      const key = keys[index]?.slice(3) ?? "";
      field.button.disabled = !action.enabled;
      field.button.dataset.state = action.state;
      field.icon.hidden = !action.icon;
      if (action.icon) field.icon.dataset.supportIcon = action.icon;
      field.button.title = action.detail;
      if (key) field.button.setAttribute("aria-keyshortcuts", key);
      else field.button.removeAttribute("aria-keyshortcuts");
      field.key.hidden = !key;
      text(field.key, key);
      text(field.name, action.name);
      text(field.status, action.detail);
    });
  }

  showTickets(tickets?: number, cap?: number): void {
    this.team.hidden = tickets === undefined;
    text(this.tickets, tickets === undefined ? "" : "队伍补给券 " + tickets + (cap ? "/" + cap : ""));
  }

  clear(): void {
    this.show([]);
    this.showTickets();
    this.preview();
  }
}
