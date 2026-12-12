import type { CatalogLevel, MatchPlayer, UpgradeAttribute, Wave } from "./protocol.js";
import { element, text } from "./view.js";

export const attributeNames: Record<UpgradeAttribute, string> = {
  firepower: "火力",
  vitality: "体魄",
  mobility: "机动",
};

const attributes = Object.keys(attributeNames) as UpgradeAttribute[];

function waveClock(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

export class BattleHud {
  private readonly panel = element("progression-panel");
  private readonly rankButtons = new Map(attributes.map((attribute) => [
    attribute, element<HTMLButtonElement>("attribute-" + attribute),
  ]));
  private readonly statsButton = element<HTMLButtonElement>("toggle-stats");
  private readonly xp = element<HTMLProgressElement>("experience-progress");
  private readonly wavePanel = element("wave-panel");
  private readonly waveSteps = element("wave-steps");
  private waveItems = new Map<number, HTMLLIElement>();

  constructor() {
    this.statsButton.addEventListener("click", () => {
      const open = this.panel.classList.toggle("stats-open");
      this.statsButton.setAttribute("aria-expanded", String(open));
    });
  }

  onUpgrade(callback: (attribute: UpgradeAttribute) => void): void {
    for (const [attribute, button] of this.rankButtons) {
      button.addEventListener("click", () => callback(attribute));
    }
  }

  showProgression(player: MatchPlayer | undefined, canUpgrade: boolean, level?: CatalogLevel): void {
    const progress = player?.progression;
    this.panel.hidden = !progress;
    if (!progress) return;

    text(element("level-value"), "等级 " + progress.level);
    text(element("kill-value"), "个人击杀 " + progress.kills);
    const { xp, nextLevelXp, unspentPoints, stats } = progress;
    this.panel.classList.toggle("has-points", unspentPoints > 0);
    text(element("points-value"), "可分配 " + unspentPoints + " 点");
    text(element("experience-value"), nextLevelXp === null ? "累计经验 " + xp : "经验 " + xp + "/" + nextLevelXp);
    const previousXp = level?.progression.thresholds[progress.level - 2] ?? 0;
    this.xp.max = nextLevelXp === null ? 1 : Math.max(1, nextLevelXp - previousXp);
    this.xp.value = nextLevelXp === null ? 1 : Math.max(0, xp - previousXp);
    const effective = [player.damage !== undefined ? "伤害 " + player.damage : "",
      player.moveSpeed !== undefined ? "移速 " + Math.round(player.moveSpeed) : ""].filter(Boolean);
    text(element("effective-stats"), effective.join(" · "));

    for (const [attribute, button] of this.rankButtons) {
      const rank = stats[attribute];
      const cap = level?.progression.stats[attribute].cap;
      const maxed = cap !== undefined && rank >= cap;
      button.disabled = !canUpgrade || unspentPoints < 1 || maxed;
      text(element("value-" + attribute), String(rank) + (unspentPoints > 0 && !maxed ? " ＋" : ""));
      button.setAttribute("aria-label", "分配一点" + attributeNames[attribute] + "，当前 " + rank);
    }
  }

  showWaves(waves: readonly Wave[] | undefined, elapsedMs: number, enemies: number, ended: boolean, teamKills?: number, aliveLimit?: number, queued?: number, reinforcements = false): void {
    this.wavePanel.hidden = !waves?.length;
    if (!waves?.length) return;

    if (waves.length !== this.waveItems.size ||
        waves.some((wave) => !this.waveItems.has(wave.number))) {
      this.waveSteps.textContent = "";
      this.waveItems.clear();
      for (const wave of waves) {
        const mark = document.createElement("li");
        mark.textContent = String(wave.number);
        this.waveItems.set(wave.number, mark);
        this.waveSteps.append(mark);
      }
    }

    const next = waves.find((wave) => wave.startsAtMs > elapsedMs);
    const active = [...waves].reverse().find((wave) => wave.startsAtMs <= elapsedMs);
    const cleared = (wave: Wave) => wave.spawned >= wave.planned && wave.alive === 0;
    for (const wave of waves) {
      const mark = this.waveItems.get(wave.number);
      if (!mark) continue;
      const future = wave.startsAtMs > elapsedMs;
      const complete = cleared(wave);
      const status = future ? "等待" : complete ? "已清理" : "来敌";
      mark.dataset.state = future ? "next" : complete ? "done" : "active";
      mark.setAttribute("aria-label", "第 " + wave.number + " 波 " + status);
    }

    const current = active ? "第 " + active.number + " 波 · 来敌 " + active.spawned + "/" + active.planned : "整备";
    text(element("wave-value"), current);
    text(element("pressure-value"), (reinforcements ? "增援 " : "场上 ") + enemies + (aliveLimit === undefined ? "" : "/" + aliveLimit) +
      (teamKills === undefined ? "" : " · 击杀 " + teamKills));
    const queue = element("wave-queue");
    queue.hidden = !queued || ended;
    text(queue, queued ? "待入场 " + queued : "");
    const hint = ended ? "对局结束" : next ? "第 " + next.number + " 波 · " + waveClock(next.startsAtMs - elapsedMs) :
      "最后一波";
    text(element("wave-next"), hint);
  }

  clear(): void {
    this.panel.classList.remove("stats-open", "has-points");
    this.statsButton.setAttribute("aria-expanded", "false");
    this.panel.hidden = true;
    this.wavePanel.hidden = true;
  }
}
