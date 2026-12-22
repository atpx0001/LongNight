import type { ArrivalSide, CatalogLevel, MatchPlayer, MatchState, UpgradeAttribute, Wave } from "./protocol.js";
import { clock, gateName, icons, NightLine, setIcon, shape, type NightWave } from "./pixel-ui.js";
import { element, onPress, text } from "./view.js";

export const attributeNames: Record<UpgradeAttribute, string> = {
  firepower: "火力",
  vitality: "体魄",
  mobility: "机动",
};

const attributes = Object.keys(attributeNames) as UpgradeAttribute[];
const attributeEffects: Record<UpgradeAttribute, string> = {
  firepower: "伤害", vitality: "生命", mobility: "移速",
};
const foldAfterMs = 8000;

function waveCleared(wave: Wave): boolean {
  return wave.spawned >= wave.planned && wave.alive === 0;
}

export function nightWaves(waves: readonly Wave[], elapsedMs: number): NightWave[] {
  const next = waves.find((wave) => wave.startsAtMs > elapsedMs);
  return waves.map((wave) => ({
    startsAtMs: wave.startsAtMs,
    state: wave === next ? "next" : wave.startsAtMs > elapsedMs ? "later" : waveCleared(wave) ? "done" : "now",
  }));
}

/** Countdown, waves and the local player's own state. */
export class BattleHud {
  private readonly root = element("game");
  private readonly countdown = element("game-clock");
  private readonly nightBar = element("night-line");
  private readonly night = new NightLine(this.nightBar);
  private readonly waveLine = element("wave-line");
  private readonly warning = element("wave-warning");
  private readonly alarms: Record<ArrivalSide, HTMLElement> = {
    west: element("alarm-west"), east: element("alarm-east"),
  };
  private readonly self = element("self-panel");
  private readonly perks = element("perks");
  private readonly levelButton = element<HTMLButtonElement>("level-button");
  private readonly perkButtons = new Map(attributes.map((attribute) => {
    const button = element<HTMLButtonElement>("attribute-" + attribute);
    const icon = document.createElement("i");
    const name = document.createElement("b");
    const gain = document.createElement("span");
    const pips = document.createElement("span");
    const key = document.createElement("kbd");
    setIcon(icon, icons[attribute]);
    pips.className = "pips";
    name.textContent = attributeNames[attribute];
    key.textContent = String(attributes.indexOf(attribute) + 1);
    key.setAttribute("aria-hidden", "true");
    button.append(icon, name, gain, pips, key);
    return [attribute, { button, gain, pips }];
  }));
  private points = 0;
  private folded = false;
  private foldTimer = 0;

  constructor() {
    for (const alarm of Object.values(this.alarms)) alarm.prepend(shape("chevron"));
    onPress(element<HTMLButtonElement>("perks-later"), () => this.fold(true));
    onPress(this.levelButton, () => this.fold(false));
  }

  onUpgrade(callback: (attribute: UpgradeAttribute) => void): void {
    for (const [attribute, { button }] of this.perkButtons) onPress(button, () => callback(attribute));
    window.addEventListener("keydown", (event) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      const attribute = attributes[["Digit1", "Digit2", "Digit3"].indexOf(event.code)];
      if (attribute && !this.perkButtons.get(attribute)!.button.disabled) callback(attribute);
    });
  }

  // An unanswered card gets out of the way. The point stays available from
  // the level label next to the health bar.
  private fold(folded: boolean): void {
    this.folded = folded;
    window.clearTimeout(this.foldTimer);
    if (!folded) this.foldTimer = window.setTimeout(() => this.fold(true), foldAfterMs);
    this.showPerks();
  }

  private showPerks(): void {
    const waiting = this.points > 0;
    this.perks.hidden = !waiting || this.folded;
    this.levelButton.disabled = !waiting || !this.folded;
    this.levelButton.classList.toggle("has-points", waiting && this.folded);
    text(this.levelButton, waiting && this.folded ? "可加 " + this.points + " 点" : this.levelButton.dataset.level ?? "");
  }

  showSelf(player: MatchPlayer | undefined, canUpgrade: boolean, level?: CatalogLevel): void {
    const { hp, maxHp, progression } = player ?? {};
    const known = hp !== undefined && maxHp !== undefined;
    this.self.hidden = !known;
    const ratio = known ? Math.max(0, Math.min(1, hp / Math.max(1, maxHp))) : 1;
    this.root.classList.toggle("critical", known && ratio <= .3 && !player?.downed);
    if (known) {
      text(element("local-health"), String(hp));
      text(element("local-max-health"), "/" + maxHp);
      element("health-bar").style.setProperty("--part", ratio * 100 + "%");
    }

    const xpBar = element("xp-bar");
    xpBar.hidden = this.levelButton.hidden = !progression;
    if (progression) {
      const { xp, nextLevelXp, stats, unspentPoints } = progression;
      const from = level?.progression.thresholds[progression.level - 2] ?? 0;
      xpBar.style.setProperty("--part", (nextLevelXp === null ? 100
        : Math.max(0, Math.min(1, (xp - from) / Math.max(1, nextLevelXp - from))) * 100) + "%");
      this.levelButton.dataset.level = progression.level + " 级";
      this.levelButton.title = nextLevelXp === null ? "累计经验 " + xp : "经验 " + xp + "/" + nextLevelXp;
      text(element("perks-title"), "升到 " + progression.level + " 级，选一项强化");
      for (const [attribute, { button, gain, pips }] of this.perkButtons) {
        const rank = stats[attribute];
        const rule = level?.progression.stats[attribute];
        const cap = rule?.cap ?? rank;
        const maxed = rule !== undefined && rank >= cap;
        const bonus = [rule?.rateBonus ? "+" + Math.round(rule.rateBonus * 100) + "%" : "",
          rule?.flatBonus ? "+" + rule.flatBonus : ""].filter(Boolean).join(" ");
        button.disabled = !canUpgrade || unspentPoints < 1 || maxed;
        text(gain, maxed ? "已满级" : attributeEffects[attribute] + (bonus ? " " + bonus : "提升"));
        button.setAttribute("aria-label", "加一点" + attributeNames[attribute] + "，" + gain.textContent +
          "，当前 " + rank + (rule ? "/" + cap : ""));
        if (pips.children.length !== cap) {
          pips.replaceChildren(...Array.from({ length: cap }, () => document.createElement("i")));
        }
        [...pips.children].forEach((pip, index) => pip.classList.toggle("on", index < rank));
      }
    }

    const points = player?.downed ? 0 : progression?.unspentPoints ?? 0;
    const changed = points !== this.points;
    this.points = points;
    if (changed && points > 0) this.fold(false);
    else this.showPerks();
  }

  showNight(snapshot: MatchState, level?: CatalogLevel): void {
    const { elapsedMs, remainingMs, waves = [] } = snapshot;
    const ended = snapshot.type === "match.ended";
    this.countdown.hidden = this.nightBar.hidden = false;
    text(this.countdown, clock(remainingMs));
    this.night.show(elapsedMs, level?.durationMs ?? elapsedMs + remainingMs, nightWaves(waves, elapsedMs));

    const warning = ended ? null : snapshot.warning;
    const sides = (wave: { side: ArrivalSide; sides?: ArrivalSide[] }) => wave.sides?.length ? wave.sides : [wave.side];
    const next = waves.find((wave) => wave.startsAtMs > elapsedMs);
    const current = [...waves].reverse().find((wave) => wave.startsAtMs <= elapsedMs);
    const arriving = current && current.spawned < current.planned ? current : undefined;
    const shown = warning ? undefined : arriving ?? next;
    const title = document.createElement("b");
    let detail = "";
    if (warning) {
      title.textContent = "第 " + warning.wave + " 波";
      detail = " · " + gateName(sides(warning)) + " · " + clock(warning.spawnsAtMs - elapsedMs);
    } else if (shown) {
      title.textContent = "第 " + shown.number + (shown === arriving ? " 波来袭" : " 波");
      detail = " · " + gateName(sides(shown)) + (shown === arriving ? "" : " · " + clock(shown.startsAtMs - elapsedMs));
    } else if (waves.length) {
      title.textContent = "最后一波，守到天亮";
    }
    if (this.waveLine.textContent !== title.textContent + detail) this.waveLine.replaceChildren(title, detail);
    this.waveLine.classList.toggle("hot", Boolean(warning || (shown && shown === arriving)));

    for (const side of ["west", "east"] as const) {
      const alert = Boolean(warning && sides(warning).includes(side));
      this.root.classList.toggle("alarm-" + side, alert);
      if (alert && warning) {
        text(this.alarms[side].querySelector("span")!, "第 " + warning.wave + " 波 · " +
          Math.max(0, Math.ceil((warning.spawnsAtMs - elapsedMs) / 1000)) + " 秒");
      }
    }
    text(this.warning, warning ? "第 " + warning.wave + " 波即将从" + gateName(sides(warning)) + "来袭" : "");
  }

  clear(): void {
    window.clearTimeout(this.foldTimer);
    this.points = 0;
    this.folded = false;
    this.showSelf(undefined, false);
    this.countdown.hidden = this.nightBar.hidden = true;
    this.root.classList.remove("alarm-west", "alarm-east");
    text(this.waveLine, "");
    text(this.warning, "");
  }
}
