import { classColor, roomLevel, type CatalogLevel, type DistrictMap, type MatchEnemy, type MatchEvent,
  type MatchPlayer, type MatchState, type RoomState, type TeamMember, type SearchCancelReason, type UpgradeAttribute } from "./protocol.js";
import { CityScene, type Operator, type SceneEffect, type SceneFrame } from "./scene.js";
import { element, setPortrait, text } from "./view.js";
import { BattleHud } from "./battle-hud.js";
import {
  SupportHud, supportBlockLabels, supportIcon, supportNames, supportObjectStatus, supportRange, type SupportAction,
} from "./support-hud.js";

const resultReason = {
  dawn: "天亮了，队伍坚持到了最后。",
  team_down: "队伍已全员倒地。",
  team_left: "队伍已全部离场。",
};

const interactionLabels = { rescue: "救援", ammo: "弹药", medical: "医疗" };
const sideLabels = { west: "西街口", east: "东街口" };
const searchReasons: Record<SearchCancelReason, string> = {
  cancelled: "已取消",
  out_of_range: "离开点位范围",
  damaged: "受到攻击",
  offline: "连接中断",
  taken: "队友已完成",
  rescue: "转为救援",
  no_voucher: "队伍补给券已用完",
};

function windupProgress(enemy: MatchEnemy, room: RoomState, elapsed: number): number | undefined {
  if (enemy.action) {
    return enemy.action.phase === "windup" ? actionProgress(enemy.action.startedAtMs, enemy.action.endsAtMs, elapsed)
      : undefined;
  }
  const swing = enemy.swing;
  if (!swing || swing.resolvesAtMs <= elapsed) return undefined;
  const skills = room.config?.enemies.find(({ id }) => id === enemy.kindId)?.skillIds;
  const melee = room.config?.skills.find((skill) => skill.id === swing.skillId ||
    (skill.effectType === "meleeSwing" && skills?.includes(skill.id)));
  const windup = melee?.params.windupMs;
  const startedAt = swing.startedAtMs ?? swing.resolvesAtMs - (typeof windup === "number" ? windup : 1);
  return actionProgress(startedAt, swing.resolvesAtMs, elapsed);
}

function actionProgress(start: number, end: number, elapsed: number): number {
  return Math.max(0, Math.min(1, (elapsed - start) / Math.max(1, end - start)));
}

function clock(milliseconds: number): string {
  const seconds = Math.ceil(milliseconds / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

export class MatchView {
  private readonly battle = new BattleHud();
  private readonly scene = new CityScene(element<HTMLCanvasElement>("scene"));
  get actors() { return this.scene.actors; }
  private readonly support: SupportHud;
  private supportPreview?: string;
  private supportRanges = new Map<string, { radius: number; color: string }>();
  private readonly members = element<HTMLUListElement>("game-members");
  private readonly result = element("result-panel");
  private readonly stats = element("local-stats");
  private readonly warning = element("wave-warning");
  private readonly rescueProgress = element<HTMLProgressElement>("rescue-progress");
  private readonly rescuePanel = element("rescue-panel");
  private readonly feedback = element<HTMLOutputElement>("match-feedback");
  private readonly interactButton = element("interact-button");
  private readonly defaultInteractLabel = this.interactButton.getAttribute("aria-label")!;
  private readonly interact = element("interact-label");
  private readonly interactIcon = element("interact-icon");
  private readonly searchIcon = element("search-icon");
  private readonly supportInteractIcon = element("support-interact-icon");
  private lastEnemies = new Map<string, MatchEnemy>();
  private readonly rows = new Map<string, { row: HTMLLIElement; name: HTMLSpanElement; detail: HTMLSpanElement }>();
  private feedbackTimeout = 0;

  constructor(useSkill: (skillId: string) => void) {
    this.support = new SupportHud(useSkill, (skillId) => {
      this.supportPreview = skillId;
      this.updateSupportPreview();
    });
    const atlas = new Image();
    atlas.addEventListener("load", () => {
      if (atlas.naturalWidth === 160 && atlas.naturalHeight === 32) {
        element("viewport").classList.add("hud-atlas-ready");
      }
    });
    atlas.src = "./art/v3/ui/demo-hud-icons.png";
    const battleAtlas = new Image();
    battleAtlas.addEventListener("load", () => {
      if (battleAtlas.naturalWidth === 192 && battleAtlas.naturalHeight === 32) {
        element("viewport").classList.add("battle-atlas-ready");
      }
    });
    battleAtlas.src = "./art/v3/ui/wave-survival-icons.png";
  }

  onUpgrade(callback: (attribute: UpgradeAttribute) => void): void {
    this.battle.onUpgrade(callback);
  }

  setProgression(player: MatchPlayer | undefined, canUpgrade: boolean, level?: CatalogLevel): void {
    this.battle.showProgression(player, canUpgrade, level);
  }

  setSupport(
    room: RoomState | null, snapshot: MatchState | null, self: MatchPlayer | undefined,
    canUse: boolean, pending: ReadonlyMap<string, unknown>,
  ): void {
    this.support.showTickets(snapshot?.teamSupplyVouchers, snapshot?.teamSupplyVoucherCap);
    this.supportRanges.clear();
    const actions: SupportAction[] = [];
    if (room && snapshot && self && snapshot.type !== "match.ended") {
      const catalog = room.config?.skills ?? [];
      const classId = self.classId ?? room.players.find((member) => member.playerId === self.playerId)?.classId;
      const order = room.config?.classes.find((entry) => entry.id === classId)?.skillIds ?? [];
      const active = [...(self.activeSkills ?? [])].sort((a, b) => order.indexOf(a.skillId) - order.indexOf(b.skillId));
      for (const slot of active) {
        const skill = catalog.find(({ id }) => id === slot.skillId);
        const icon = supportIcon(skill);
        const radius = supportRange(skill);
        if (canUse && radius) this.supportRanges.set(slot.skillId, { radius, color: classColor(classId ?? null) });
        const box = snapshot.supportObjects?.find((object) =>
          object.ownerPlayerId === self.playerId && object.skillId === slot.skillId);
        const field = snapshot.slowFields?.find((object) =>
          object.ownerPlayerId === self.playerId && object.skillId === slot.skillId);
        const waiting = pending.has(slot.skillId);
        const enabled = canUse && slot.state === "ready" && !slot.blockedReason && !waiting;
        const time = Math.ceil(slot.remainingMs / 1000);
        const cooldown = time > 0 ? "冷却 " + time + " 秒" : "";
        let state: SupportAction["state"] = enabled ? "ready" : slot.state === "cooldown" ? "cooldown" : "unavailable";
        let detail = slot.state === "exhausted" ? "本局已用尽" : slot.blockedReason ? supportBlockLabels[slot.blockedReason] :
          cooldown || (enabled ? "可用" : "当前不可用");
        if (box) {
          state = box.state === "claimed" ? "claimed" : "deployed";
          detail = supportObjectStatus(box, snapshot.elapsedMs) + (cooldown ? " · " + cooldown : "");
        } else if (field) {
          state = "deployed";
          const duration = Math.max(0, Math.ceil((field.expiresAtMs - snapshot.elapsedMs) / 1000));
          detail = "减速中 " + duration + " 秒" + (cooldown ? " · " + cooldown : "");
        }
        if (waiting) {
          state = "pending";
          detail = "等待确认";
        }
        if (!waiting && slot.usesRemaining != null && slot.state !== "exhausted") detail += " · 余 " + slot.usesRemaining;
        actions.push({ id: slot.skillId, name: skill?.name ?? slot.skillId, icon, state, detail, enabled });
      }
    }
    this.support.show(actions);
    this.updateSupportPreview();
  }

  private updateSupportPreview(): void {
    this.scene.setSupportRange(this.supportPreview ? this.supportRanges.get(this.supportPreview) : undefined);
  }

  notify(message: string): void {
    this.feedback.value = message;
    window.clearTimeout(this.feedbackTimeout);
    this.feedbackTimeout = window.setTimeout(() => { this.feedback.value = ""; }, 2200);
  }

  private clearFeedback(): void {
    this.feedback.value = "";
    window.clearTimeout(this.feedbackTimeout);
  }

  setAim(aim: { x: number; y: number } | null): void {
    this.scene.setAim(aim);
  }

  clear(): void {
    this.battle.clear();
    this.supportRanges.clear();
    this.support.clear();
    this.lastEnemies.clear();
    this.scene.show(null);
    this.rows.clear();
    this.members.textContent = "";
    this.result.hidden = this.stats.hidden = this.warning.hidden = this.rescuePanel.hidden = true;
    element("game-clock").hidden = element("health-bar").hidden = true;
    element("game").classList.remove("settled");
    setPortrait(element("local-portrait"));
    text(this.interact, "交互");
    this.interactButton.setAttribute("aria-label", this.defaultInteractLabel);
    this.interactIcon.dataset.icon = "hand";
    this.interactIcon.hidden = false;
    this.searchIcon.hidden = this.supportInteractIcon.hidden = true;
    this.clearFeedback();
  }

  showDemo(frame: SceneFrame, role: string, effects: readonly SceneEffect[] = []): void {
    const player = frame.players[0];
    if (element("local-portrait").dataset.actor !== player.classId) {
      text(element("game-title-text"), "本地试玩 · 动作预览");
      text(this.interact, "换职业");
      this.interactButton.setAttribute("aria-label", "切换预览职业，也可按 E 键");
      setPortrait(element("local-portrait"), player.classId);
      this.showRows([{ id: player.id, name: role, classId: player.classId, detail: "视距 " + frame.vision?.range }], player.id);
    }
    this.scene.show(frame, effects);
  }

  show(snapshot: MatchState, room: RoomState, map: DistrictMap | undefined, showEvents: boolean): void {
    const self = snapshot.players.find((player) => player.playerId === room.selfPlayerId);
    const ended = snapshot.type === "match.ended";
    const level = roomLevel(room);
    text(element("game-title-text"), "房间 " + room.roomCode + " · " + (ended ? "对局结束" : "距天亮"));
    element("game-clock").hidden = ended;
    text(element("game-clock"), clock(snapshot.remainingMs));
    element("game").classList.toggle("settled", ended);
    setPortrait(element("local-portrait"), self?.classId);

    this.stats.hidden = self?.hp === undefined || self?.maxHp === undefined || self?.ammo === undefined;
    const health = element("health-bar");
    health.hidden = this.stats.hidden;
    if (!this.stats.hidden && self) {
      const ratio = (self.hp ?? 0) / Math.max(1, self.maxHp ?? 1);
      health.style.setProperty("--life", Math.min(1, Math.max(0, ratio)) * 100 + "%");
      health.classList.toggle("critical", ratio <= .3);
      const roleName = room.config?.classes.find(({ id }) => id === self.classId)?.name;
      const role = element("local-role");
      role.hidden = !roleName;
      text(role, roleName ?? "");
      text(element("local-health"), "生命 " + self.hp + "/" + self.maxHp);
      text(element("local-ammo"), "弹药 " + self.ammo);
    }

    this.battle.showWaves(snapshot.waves, snapshot.elapsedMs, snapshot.reinforcementAlive ?? snapshot.enemies?.length ?? 0,
      ended, snapshot.teamKills, snapshot.maxAliveEnemies, snapshot.queuedSpawns, snapshot.reinforcementAlive !== undefined);
    const warning = ended ? null : snapshot.warning;
    this.warning.hidden = !warning;
    if (warning) {
      const sides = warning.sides?.length ? warning.sides : [warning.side];
      const entrance = sides.length > 1 ? "← 东西街口 →" :
        (warning.side === "west" ? "← " : "→ ") + sideLabels[warning.side];
      const countdown = Math.max(0, Math.ceil((warning.spawnsAtMs - snapshot.elapsedMs) / 1000));
      text(this.warning, entrance + " · 第" + warning.wave + "波 · " + countdown + "秒");
    }

    this.showInteraction(snapshot, room, ended ? undefined : self, level);

    this.result.hidden = !ended;
    if (ended) {
      const result = snapshot.result;
      this.result.dataset.outcome = result?.outcome ?? "";
      text(element("result-title"), result ? (result.outcome === "win" ? "生存成功" : "生存失败") : "对局已结束");
      text(element("result-reason"), result ? resultReason[result.reason] : "");
      const team = element("result-stats");
      const searches = result?.searchesCompleted ?? snapshot.searchesCompleted;
      const totals = [
        result?.teamKills !== undefined ? "队伍击杀 " + result.teamKills : "",
        result?.wavesCleared !== undefined ?
          "清理 " + result.wavesCleared + "/" + (snapshot.waves?.length ?? "—") + " 波" : "",
        searches !== undefined ? "完成搜索 " + searches + " 次" : "",
      ].filter(Boolean);
      team.hidden = !totals.length;
      text(team, totals.join(" · "));
      const personal = element("result-members");
      personal.hidden = !result?.players?.length;
      personal.textContent = "";
      for (const { playerId, progression } of result?.players ?? []) {
        const row = document.createElement("li");
        const name = room.players.find((member) => member.playerId === playerId)?.name ?? playerId;
        row.textContent = name + " · 等级 " + progression.level + " · 击杀 " + progression.kills + " · 经验 " + progression.xp;
        personal.append(row);
      }
    }

    const players: Operator[] = snapshot.players.map((player) => {
      const member = room.players.find(({ playerId }) => playerId === player.playerId);
      const classId = player.classId ?? member?.classId ?? null;
      return {
        id: player.playerId,
        label: member?.name ?? player.playerId,
        classId: classId ?? undefined,
        color: classColor(classId),
        x: player.x,
        y: player.y,
        hpRatio: player.hp !== undefined && player.maxHp !== undefined ? player.hp / player.maxHp : undefined,
        downed: player.downed,
        level: player.progression?.level,
        connected: player.connected ?? member?.connected,
        facing: player.facing,
        targeted: self?.interaction?.targetId === player.playerId || self?.rescue?.targetPlayerId === player.playerId,
      };
    });
    const enemies = snapshot.enemies?.map((enemy) => ({
      ...enemy,
      id: enemy.enemyId,
      name: room.config?.enemies.find(({ id }) => id === enemy.kindId)?.name ?? "丧尸",
      marked: enemy.markedUntilMs > snapshot.elapsedMs,
      slowed: enemy.slowMultiplier < 1 || enemy.slowedUntilMs > snapshot.elapsedMs,
      windupProgress: windupProgress(enemy, room, snapshot.elapsedMs),
      chargeProgress: enemy.action?.kind === "charge" && enemy.action.phase === "active"
        ? actionProgress(enemy.action.startedAtMs, enemy.action.endsAtMs, snapshot.elapsedMs)
        : undefined,
    }));
    const effects = showEvents ? this.effects(snapshot, room, snapshot.events ?? [], map) : [];
    const visionRange = self?.visionRange ?? room.config?.classes.find(({ id }) => id === self?.classId)?.visionRange;
    this.draw({
      selfId: room.selfPlayerId,
      world: snapshot.world,
      elapsedMs: snapshot.elapsedMs,
      players,
      map,
      door: snapshot.door ?? undefined,
      vision: map?.vision && visionRange && self?.facing ? { facing: self.facing, range: visionRange } : undefined,
      enemies,
      supplies: snapshot.supplies,
      ammoWaypoint: ended ? undefined : snapshot.ammoWaypoint,
      slowFields: snapshot.slowFields,
      supportObjects: snapshot.supportObjects,
      searchRules: level?.supplies,
      searches: snapshot.players.flatMap((player) => player.search ? [player.search] : []),
      interactionTarget: self?.interaction?.kind === "rescue" ? self.interaction.targetId :
        self?.search?.supplyId ?? self?.interaction?.targetId,
    }, effects, room.hostPlayerId);
    if (map?.vision) this.showTeam(snapshot.team ?? [], room);
    this.lastEnemies = new Map(map?.vision ? [] : snapshot.enemies?.map((enemy) => [enemy.enemyId, enemy]));
  }

  private showInteraction(
    snapshot: MatchState, room: RoomState, self: MatchPlayer | undefined, level?: CatalogLevel,
  ): void {
    const rescue = self && (self.rescue ?? snapshot.players.find((player) =>
      player.rescue?.targetPlayerId === room.selfPlayerId)?.rescue);
    const search = self?.search;
    const progress = rescue ?? search;
    const interaction = self?.interaction;
    const supply = snapshot.supplies?.find((item) => item.supplyId === (search?.supplyId ?? interaction?.targetId));
    const canRescue = interaction?.kind === "rescue" &&
      (!snapshot.team || snapshot.players.some(({ playerId }) => playerId === interaction.targetId));
    const box = interaction?.kind === "support" && !search
      ? snapshot.supportObjects?.find(({ supportId }) => supportId === interaction.targetId) : undefined;
    const canSearch = Boolean(level && supply && !canRescue && !box);
    const voucher = search?.useVoucher ?? Boolean(canSearch && supply?.voucherAvailable);
    this.rescuePanel.hidden = !progress && !canSearch && !canRescue && !box;
    this.rescueProgress.hidden = !progress;
    this.rescuePanel.dataset.mode = rescue || canRescue ? "rescue" : box ? "support" : voucher ? "voucher" : "search";

    if (progress) {
      this.rescueProgress.max = progress.requiredMs;
      this.rescueProgress.value = progress.elapsedMs;
      let label = (voucher ? "用券搜索 " : "正在搜索 ") + (supply ? interactionLabels[supply.kind] : "补给");
      if (rescue) {
        const name = room.players.find(({ playerId }) => playerId === rescue.targetPlayerId)?.name ?? "队友";
        label = rescue.targetPlayerId === room.selfPlayerId ? "队友正在救你" : "正在救援 " + name;
      }
      text(element("rescue-label"), label + " · " + (progress.elapsedMs / 1000).toFixed(1) + "/" +
        (progress.requiredMs / 1000).toFixed(1) + " 秒" +
        (search && !rescue ? (canRescue ? " · 长按优先救援" : " · 再按取消") : ""));
    } else if (canRescue) {
      text(element("rescue-label"), "长按救援队友");
    } else if (box) {
      const reward = box.kind === "ammo_crate" ? "弹药 +" : "队伍补给券 +";
      text(element("rescue-label"), "点按领取" + supportNames[box.kind] + " · " + reward + box.amount);
    } else if (canSearch && supply) {
      const duration = supply.searchMs ?? level?.supplies[supply.supplyId]?.durationMs;
      text(element("rescue-label"), (voucher ? "用券搜索" : "点按搜索") + interactionLabels[supply.kind] +
        (duration ? " · " + (duration / 1000).toFixed(1) + " 秒" : ""));
    }

    const label = box ? "领取" : canSearch && supply
      ? (search ? "取消" : (voucher ? "用券" : "搜") + interactionLabels[supply.kind])
      : canRescue ? "救援" : !snapshot.team && interaction && interaction.kind !== "support" ?
        interactionLabels[interaction.kind] : "交互";
    text(this.interact, label);
    this.interactIcon.hidden = canSearch || Boolean(box);
    this.searchIcon.hidden = !canSearch || voucher;
    this.searchIcon.dataset.battleIcon = search ? "search-active" : "search-available";
    this.supportInteractIcon.hidden = !box && !(canSearch && voucher);
    if (box || voucher) this.supportInteractIcon.dataset.supportIcon = box?.kind ?? "voucher";
    this.interactIcon.dataset.icon = (supply || !snapshot.team) && interaction?.kind === "medical" ? "health" :
      (supply || !snapshot.team) && interaction?.kind === "ammo" ? "ammo" : "hand";
  }

  private draw(frame: SceneFrame, effects: readonly SceneEffect[] = [], hostId?: string): void {
    this.scene.show(frame, effects);
    if (frame.map?.vision) return;
    this.showRows(frame.players.map((player) => ({
      id: player.id,
      name: player.label,
      classId: player.classId,
      detail: player.x.toFixed(1) + ", " + player.y.toFixed(1),
      downed: player.downed,
      connected: player.connected,
      level: player.level,
    })), frame.selfId, hostId);
  }

  private showTeam(team: readonly TeamMember[], room: RoomState): void {
    this.showRows(team.map((player) => ({
      id: player.playerId,
      name: room.players.find(({ playerId }) => playerId === player.playerId)?.name ?? player.playerId,
      detail: player.hp + "/" + player.maxHp,
      classId: player.classId,
      ratio: player.hp / Math.max(1, player.maxHp),
      downed: player.downed,
      connected: player.connected,
    })), room.selfPlayerId, room.hostPlayerId);
  }

  private showRows(
    members: { id: string; name: string; detail: string; classId?: string; ratio?: number; downed?: boolean; connected?: boolean; level?: number }[],
    selfId: string, hostId?: string,
  ): void {
    for (const [id, field] of this.rows) {
      if (!members.some((member) => member.id === id)) {
        field.row.remove();
        this.rows.delete(id);
      }
    }
    for (const member of members) {
      let field = this.rows.get(member.id);
      if (!field) {
        const row = document.createElement("li");
        row.dataset.playerId = member.id;
        const name = document.createElement("span");
        const detail = document.createElement("span");
        detail.className = "member-detail";
        row.append(name, detail);
        field = { row, name, detail };
        this.rows.set(member.id, field);
        this.members.append(row);
      }

      const status = [
        member.id === hostId ? "房主" : "",
        member.connected === false ? "离线" : "",
        member.downed ? "倒地" : "",
        member.id === selfId ? "你" : "",
        member.level !== undefined ? "Lv." + member.level : "",
      ].filter(Boolean);
      field.row.dataset.self = String(member.id === selfId);
      field.row.dataset.downed = String(Boolean(member.downed));
      field.row.style.setProperty("--role", classColor(member.classId ?? null));
      if (member.ratio !== undefined) field.row.style.setProperty("--hp", (member.ratio * 100) + "%");
      text(field.name, [member.name, ...status].join(" · "));
      text(field.detail, member.detail);
    }
  }

  private effects(
    snapshot: MatchState, room: RoomState, events: readonly MatchEvent[], map: DistrictMap | undefined,
  ): SceneEffect[] {
    const visuals: SceneEffect[] = [];
    const member = (id: string) => room.players.find(({ playerId }) => playerId === id);
    const player = (id: string) => snapshot.players.find(({ playerId }) => playerId === id);
    const skill = (id: string) => room.config?.skills.find((item) => item.id === id)?.name;
    const self = room.selfPlayerId;
    const level = roomLevel(room);
    const swipe = (enemyId: string) => {
      const enemy = snapshot.enemies?.find((item) => item.enemyId === enemyId);
      if (enemy) visuals.push({ at: enemy, color: "#f0aa85", cue: { kind: "swipe", actorId: enemyId } });
    };

    const confirmedHits = new Map(events.flatMap((event) =>
      event.type === "shot" && event.enemyId ? [[event.enemyId, event.to] as const] : []));
    let message = "";
    let earnedXp = 0;
    let localLevel = 0;
    let localKills = 0;
    for (const event of events) {
      switch (event.type) {
        case "shot": {
          const shooter = member(event.playerId);
          visuals.push({
            at: event.to,
            from: event.from,
            color: classColor(shooter?.classId ?? null),
            text: event.enemyId ? "−" + event.damage : undefined,
            hitId: event.enemyId ?? undefined,
            cue: { kind: "fire", actorId: event.playerId },
            blocked: event.blocked,
            bonusDamage: event.bonusDamage,
          });
          break;
        }
        case "emptyAmmo":
          if (event.playerId === self) message = (skill(event.skillId) ?? "射击") + "弹药不足，寻找弹药点。";
          break;
        case "enemyAttack": {
          const hit = player(event.playerId);
          if (hit) {
            const attack = event.attackKind === "charge" ? "冲锋 " : event.attackKind === "heavy" ? "重击 " : "";
            visuals.push({ at: hit, color: "#ff9b80", text: attack + "−" + event.damage, hitId: event.playerId });
          }
          if (event.attackKind !== "charge") swipe(event.enemyId);
          break;
        }
        case "enemySwingMiss":
          if (event.attackKind !== "charge") swipe(event.enemyId);
          break;
        case "enemyInterrupted": {
          const hit = snapshot.enemies?.find(({ enemyId }) => enemyId === event.enemyId);
          if (hit) {
            visuals.push({ at: hit, color: "#bbddfa", text: skill(event.skillId) ?? "打断",
              cue: { kind: "interrupt", actorId: event.enemyId } });
          }
          break;
        }
        case "doorHit":
          swipe(event.enemyId);
          if (map && (!map.vision || snapshot.door)) {
            const { x, y, width, height } = map.door;
            visuals.push({ at: { x: x + width / 2, y: y + height / 2 }, color: "#f5bb76", impact: "door" });
          }
          break;
        case "supplyUsed": {
          const supply = snapshot.supplies?.find(({ supplyId }) => supplyId === event.supplyId);
          const who = member(event.playerId)?.name;
          if (supply) {
            visuals.push({ at: supply, color: "#f0c674", impact: "supply", searchComplete: Boolean(level) });
            if (who) message = who + (level ? "搜到" : "补充了") + interactionLabels[supply.kind] +
              (event.amount === undefined ? "" : " ＋" + event.amount) + (event.usedVoucher ? " · 消耗 1 张补给券" : "");
          }
          break;
        }
        case "skillCast": {
          const definition = room.config?.skills.find(({ id }) => id === event.skillId);
          const icon = supportIcon(definition);
          const caster = player(event.playerId);
          visuals.push({
            at: event,
            color: classColor(caster?.classId ?? null),
            cue: { kind: "support", actorId: event.playerId },
            supportRadius: icon === "heal" ? supportRange(definition) : undefined,
          });
          if (event.playerId === self && definition && icon !== "heal") message = definition.name + "成功";
          break;
        }
        case "skillHealed": {
          const target = player(event.targetPlayerId);
          if (target) visuals.push({ at: target, color: "#93edbc", text: "+" + event.amount, heal: true });
          const targetName = member(event.targetPlayerId)?.name;
          if (targetName && (target || !map?.vision)) message = targetName + "恢复生命 +" + event.amount;
          break;
        }
        case "supportClaimed": {
          const object = snapshot.supportObjects?.find(({ supportId }) => supportId === event.supportId);
          const at = object ?? player(event.playerId);
          const reward = event.kind === "ammo_crate" ? "弹药 +" : "队伍补给券 +";
          if (at) visuals.push({ at, color: "#f3d399", text: reward + event.amount, impact: "supply" });
          const who = member(event.playerId)?.name;
          if (who && (at || event.playerId === self || !map?.vision)) message = who + "已领取" + supportNames[event.kind] + " · " + reward + event.amount;
          break;
        }
        case "enemyKilled": {
          earnedXp += event.xpPerPlayer;
          if (event.killerPlayerId === self) localKills++;
          const last = map?.vision ? confirmedHits.get(event.enemyId) : this.lastEnemies.get(event.enemyId);
          if (last) visuals.push({
            at: last, color: "#f4c986",
            defeatedEnemy: { id: event.enemyId, kindId: event.kindId },
          });
          break;
        }
        case "levelUp":
          if (event.playerId === self) localLevel = Math.max(localLevel, event.level);
          break;
        case "searchStarted":
          if (event.playerId === self) this.clearFeedback();
          break;
        case "searchCancelled":
          if (event.playerId === self) message = "搜索中断 · " + searchReasons[event.reason];
          break;
        case "revived": {
          const who = member(event.playerId)?.name;
          const targetName = member(event.targetPlayerId)?.name;
          const target = player(event.targetPlayerId);
          if (target) visuals.push({ at: target, color: "#8bd7ca", impact: "revive" });
          if (who && targetName && (target || !map?.vision)) message = who + "救起了" + targetName;
          break;
        }
      }
    }

    if (localLevel && !message) message = "升到等级 " + localLevel + " · 可分配属性点";
    else if (!message && earnedXp) message = (localKills ? "个人击杀 +" + localKills + " · " : "队伍击杀 · ") +
      "经验 +" + earnedXp;
    if (message) this.notify(message);
    return visuals;
  }
}
