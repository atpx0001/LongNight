import { classColor, type CatalogLevel, type MatchState, type RoomState } from "./protocol.js";
import { nightWaves } from "./battle-hud.js";
import { clock, NightLine } from "./pixel-ui.js";
import { element, setPortrait, text } from "./view.js";

export type Roster = Map<string, { name: string; classId?: string }>;

/** Full-screen summary once the match has ended. */
export class ResultView {
  private readonly panel = element("result-panel");
  private readonly nightBar = element("result-night");
  private readonly night = new NightLine(this.nightBar);

  hide(): void {
    this.panel.hidden = true;
  }

  show(snapshot: MatchState, room: RoomState, roster: Roster, level?: CatalogLevel): void {
    const { result, elapsedMs, remainingMs, waves = [] } = snapshot;
    const won = result?.outcome === "win";
    const duration = level?.durationMs ?? elapsedMs + remainingMs;
    const left = remainingMs > 0 ? "，离天亮还有 " + clock(remainingMs) : "";
    this.panel.hidden = false;
    this.panel.dataset.outcome = result?.outcome ?? "";
    text(element("result-title"), !result ? "对局结束" : won ? "天亮了" : "没能撑到天亮");
    text(element("result-reason"), !result ? "" : result.reason === "dawn" ? "队伍守到了最后。" :
      (result.reason === "team_down" ? "全员倒地" : "队伍已全部离场") + left + "。");

    this.night.show(elapsedMs, duration, nightWaves(waves, elapsedMs));
    const reached = waves.filter((wave) => wave.startsAtMs <= elapsedMs).length;
    const mark = element("result-mark");
    text(mark, won ? "守满 " + Number((duration / 60000).toFixed(1)) + " 分钟"
      : (reached ? "第 " + reached + " 波 · " : "") + clock(elapsedMs));
    // Keep the caption inside the line at either end.
    const part = Math.max(0, Math.min(1, elapsedMs / Math.max(1, duration)));
    mark.style.transform = "translateX(" + -part * 100 + "%)";

    const records = result?.players ?? [];
    const best = Math.max(0, ...records.map(({ progression }) => progression.kills));
    const leaders = records.filter(({ progression }) => progression.kills === best);
    const team = element("result-members");
    team.style.setProperty("--seats", String(Math.max(1, records.length)));
    team.replaceChildren(...records.map(({ playerId, progression }) => {
      const member = roster.get(playerId);
      const row = document.createElement("li");
      const figure = document.createElement("span");
      const plate = document.createElement("div");
      const name = document.createElement("b");
      const role = document.createElement("span");
      const kills = document.createElement("strong");
      const detail = document.createElement("small");
      row.classList.toggle("me", playerId === room.selfPlayerId);
      row.style.setProperty("--role", classColor(member?.classId ?? null));
      figure.className = "portrait";
      figure.setAttribute("aria-hidden", "true");
      setPortrait(figure, member?.classId, true);
      plate.className = "plate";
      if (best > 0 && records.length > 1 && leaders.length === 1 && leaders[0].playerId === playerId) {
        const badge = document.createElement("em");
        badge.textContent = "击杀最多";
        plate.append(badge);
      }
      name.textContent = member?.name ?? playerId;
      role.textContent = room.config?.classes.find(({ id }) => id === member?.classId)?.name ?? "";
      kills.textContent = String(progression.kills);
      detail.textContent = "击杀 · " + progression.level + " 级 · 经验 " + progression.xp;
      plate.append(name, role, kills, detail);
      row.append(figure, plate);
      return row;
    }));

    const searches = result?.searchesCompleted ?? snapshot.searchesCompleted;
    const totals: [string, string][] = [];
    if (result?.teamKills !== undefined) totals.push(["队伍击杀", String(result.teamKills)]);
    if (result?.wavesCleared !== undefined) totals.push(["清理波次", result.wavesCleared + "/" + (waves.length || "—")]);
    if (searches !== undefined) totals.push(["完成搜索", String(searches)]);
    element("result-stats").replaceChildren(...totals.map(([term, value]) => {
      const row = document.createElement("div");
      const name = document.createElement("dt");
      const number = document.createElement("dd");
      name.textContent = term;
      number.textContent = value;
      row.append(name, number);
      return row;
    }));
  }
}
