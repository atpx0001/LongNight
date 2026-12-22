import { classColor, roomLevel, type CatalogLevel, type DistrictMap, type MatchEnemy, type MatchEvent,
  type MatchPlayer, type MatchState, type RoomState, type SearchCancelReason, type UpgradeAttribute } from "./protocol.js";
import { CityScene, type Operator, type SceneEffect, type SceneFrame } from "./scene.js";
import { element, setPortrait, text } from "./view.js";
import { BattleHud } from "./battle-hud.js";
import { icons, paintDisc, setIcon, type IconName } from "./pixel-ui.js";
import { ResultView, type Roster } from "./result-view.js";
import {
  SupportHud, supportBlockLabels, supportBlockShort, supportIcon, supportNames, supportObjectStatus, supportRange,
  type SupportAction,
} from "./support-hud.js";

const interactionLabels = { rescue: "救援", ammo: "弹药", medical: "医疗" };
const lowAmmo = 10;

/** What the interact key does right now, and the two lines next to it. */
interface InteractionLook {
  label: string;
  hint: string;
  icon: IconName;
  tone: "idle" | "search" | "help";
  progress?: number;
}

const tones = {
  idle: { fill: "#13243a", top: "#1e3650", rim: "#6f8ca3", alpha: .86 },
  search: { fill: "#5a3a1c", top: "#7c5226", rim: "#ffb44b", alpha: .94 },
  help: { fill: "#14443f", top: "#1d6158", rim: "#6fe8cb", alpha: .94 },
};

interface Mate {
  id: string;
  name: string;
  classId?: string;
  role?: string;
  hp?: number;
  maxHp?: number;
  downed?: boolean;
  connected?: boolean;
}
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

export class MatchView {
  private readonly battle = new BattleHud();
  private readonly scene = new CityScene(element<HTMLCanvasElement>("scene"), "v4",
    element("game").querySelectorAll<HTMLElement>(
      "#game-members, #night-hud, .match-top, .alarm, #self-panel, #perks, #joystick, .key, " +
      "#support-actions, #prompt, #result-panel",
    ));
  get actors() { return this.scene.actors; }
  private readonly support: SupportHud;
  private readonly result = new ResultView();
  private supportPreview?: string;
  private supportRanges = new Map<string, { radius: number; color: string }>();
  private readonly members = element<HTMLUListElement>("game-members");
  private readonly feedback = element<HTMLOutputElement>("match-feedback");
  private readonly downed = element("downed-line");
  private readonly prompt = element("prompt");
  private readonly ammo = element("local-ammo");
  private readonly fireButton = element("fire-button");
  private readonly interactButton = element("interact-button");
  private readonly interactIcon = element("interact-icon");
  private readonly menu = element<HTMLDetailsElement>("match-menu");
  private facts: () => [string, string][] = () => [];
  private demoRole?: string;
  private lastEnemies = new Map<string, MatchEnemy>();
  private readonly rows = new Map<string, { row: HTMLLIElement; name: HTMLElement; state: HTMLElement; detail: HTMLElement }>();
  // Everyone who has been in this match. A player who left still has a result.
  private readonly roster: Roster = new Map();
  private feedbackTimeout = 0;

  constructor(useSkill: (skillId: string) => void) {
    this.support = new SupportHud(useSkill, (skillId) => {
      this.supportPreview = skillId;
      this.updateSupportPreview();
    });
    setIcon(element("fire-icon"), icons.aim);
    setIcon(element("look-icon"), icons.look);
    const face = (id: string) => element(id).querySelector("canvas")!;
    paintDisc(face("joystick"), 108, { fill: "#0c1728", rim: "#6f8ca3", alpha: .5 });
    paintDisc(element<HTMLCanvasElement>("joystick-thumb"), 46, { fill: "#35807c", top: "#5db3a8", rim: "#b8f5e4" });
    paintDisc(face("look-button"), 46, tones.idle);
    this.showAmmo();
    this.showAction({ label: "", hint: "", icon: icons.hand, tone: "idle" });
    this.menu.addEventListener("toggle", () => this.showFacts());
  }

  onUpgrade(callback: (attribute: UpgradeAttribute) => void): void {
    this.battle.onUpgrade(callback);
  }

  setProgression(player: MatchPlayer | undefined, canUpgrade: boolean, level?: CatalogLevel): void {
    this.battle.showSelf(player, canUpgrade, level);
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
        let detail = slot.state === "exhausted" ? "本局已用尽" : slot.blockedReason ? supportBlockLabels[slot.blockedReason] :
          cooldown || (enabled ? "可用" : "当前不可用");
        if (box) {
          detail = supportObjectStatus(box, snapshot.elapsedMs) + (cooldown ? " · " + cooldown : "");
        } else if (field) {
          const duration = Math.max(0, Math.ceil((field.expiresAtMs - snapshot.elapsedMs) / 1000));
          detail = "减速中 " + duration + " 秒" + (cooldown ? " · " + cooldown : "");
        }
        if (waiting) detail = "等待确认";
        const exhausted = slot.state === "exhausted";
        if (!waiting && slot.usesRemaining != null && !exhausted) detail += " · 余 " + slot.usesRemaining;
        const params = skill?.params ?? {};
        actions.push({
          id: slot.skillId, name: skill?.name ?? slot.skillId, icon, detail, enabled,
          short: waiting ? "…" : exhausted ? "用尽" : slot.blockedReason ? supportBlockShort[slot.blockedReason] : "",
          // The last box may still be cooling down with no uses left.
          remainingMs: exhausted || waiting ? 0 : slot.remainingMs,
          cooldownMs: typeof params.cooldownMs === "number" ? params.cooldownMs : slot.remainingMs,
          uses: slot.usesRemaining == null || typeof params.usesPerMatch !== "number" ? undefined
            : { left: slot.usesRemaining, total: params.usesPerMatch },
        });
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
    this.roster.clear();
    this.members.textContent = "";
    this.result.hide();
    this.demoRole = undefined;
    this.menu.open = false;
    this.facts = () => [];
    this.downed.hidden = true;
    element("team-kills").hidden = true;
    element("game").classList.remove("settled");
    setPortrait(element("local-portrait"));
    this.showAmmo();
    this.showAction({ label: "", hint: "", icon: icons.hand, tone: "idle" });
    this.clearFeedback();
  }

  showDemo(frame: SceneFrame, role: string, effects: readonly SceneEffect[] = []): void {
    if (this.demoRole !== role) {
      this.demoRole = role;
      const name = document.createElement("b");
      name.textContent = role;
      element("wave-line").replaceChildren(name, " · 本地试玩");
      this.showAction({ label: "换职业", hint: "点一下", icon: icons.hand, tone: "help" });
      this.facts = () => [["职业", role], ["视距", String(frame.vision?.range ?? "—")]];
      this.showFacts();
    }
    this.scene.show(frame, effects);
  }

  private showFacts(): void {
    if (!this.menu.open) return;
    const list = element("match-facts");
    const rows = this.facts();
    if (list.children.length !== rows.length) {
      list.replaceChildren(...rows.map(() => {
        const row = document.createElement("div");
        row.append(document.createElement("dt"), document.createElement("dd"));
        return row;
      }));
    }
    rows.forEach(([name, value], index) => {
      const [term, detail] = [...list.children[index].children] as HTMLElement[];
      text(term, name);
      text(detail, value);
    });
  }

  private showAmmo(ammo?: number): void {
    const low = ammo !== undefined && ammo <= lowAmmo;
    text(this.ammo, ammo === undefined ? "" : String(ammo));
    this.fireButton.classList.toggle("low", low);
    this.fireButton.setAttribute("aria-label", "按住射击并拖动瞄准，可用空格键开火" +
      (ammo === undefined ? "" : "，弹药 " + ammo));
    paintDisc(this.fireButton.querySelector("canvas")!, 88, {
      fill: "#7a3c22", top: "#a4552b", rim: low ? "#ff6b57" : "#ffcb72", alpha: .92,
    });
  }

  private showAction({ label, hint, icon, tone, progress }: InteractionLook): void {
    text(this.prompt.querySelector("b")!, label);
    text(this.prompt.querySelector("span")!, hint);
    this.prompt.dataset.tone = tone;
    this.interactButton.setAttribute("aria-label", (label || "交互") + (hint ? "，" + hint : "") + "，可用 E 键");
    setIcon(this.interactIcon, icon);
    paintDisc(this.interactButton.querySelector("canvas")!, 60, { ...tones[tone], ring: progress });
  }

  show(snapshot: MatchState, room: RoomState, map: DistrictMap | undefined, showEvents: boolean): void {
    const self = snapshot.players.find((player) => player.playerId === room.selfPlayerId);
    const ended = snapshot.type === "match.ended";
    const level = roomLevel(room);
    for (const { playerId, name, classId } of room.players) this.roster.set(playerId, { name, classId: classId ?? undefined });
    element("game").classList.toggle("settled", ended);
    setPortrait(element("local-portrait"), self?.classId);
    this.showAmmo(self?.ammo);
    this.battle.showNight(snapshot, level);

    const kills = element("team-kills");
    kills.hidden = snapshot.teamKills === undefined;
    text(element("team-kill-count"), String(snapshot.teamKills ?? ""));
    this.facts = () => {
      const roleName = room.config?.classes.find(({ id }) => id === self?.classId)?.name;
      const enemies = snapshot.reinforcementAlive ?? snapshot.enemies?.length ?? 0;
      const rows: [string, string][] = [["房间", room.roomCode]];
      if (roleName) rows.push(["职业", roleName]);
      if (self?.progression) rows.push(["个人击杀", String(self.progression.kills)]);
      if (self?.damage !== undefined) rows.push(["伤害", String(self.damage)]);
      if (self?.moveSpeed !== undefined) rows.push(["移速", String(Math.round(self.moveSpeed))]);
      rows.push([snapshot.reinforcementAlive === undefined ? "场上敌人" : "增援",
        enemies + (snapshot.maxAliveEnemies === undefined ? "" : "/" + snapshot.maxAliveEnemies)]);
      if (snapshot.queuedSpawns) rows.push(["待入场", String(snapshot.queuedSpawns)]);
      return rows;
    };
    this.showFacts();

    this.showInteraction(snapshot, room, ended ? undefined : self, level);
    if (ended) {
      this.menu.open = false;
      this.result.show(snapshot, room, this.roster, level);
    } else this.result.hide();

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
    this.scene.show({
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
    }, effects);
    const role = (classId?: string) => room.config?.classes.find(({ id }) => id === classId)?.name;
    const seen = snapshot.team ?? snapshot.players;
    this.showMates(seen.filter(({ playerId }) => playerId !== room.selfPlayerId).map((player) => {
      const member = room.players.find(({ playerId }) => playerId === player.playerId);
      const classId = player.classId ?? member?.classId ?? undefined;
      return {
        id: player.playerId, name: member?.name ?? player.playerId, classId, role: role(classId),
        hp: player.hp, maxHp: player.maxHp, downed: player.downed, connected: player.connected ?? member?.connected,
      };
    }));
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
    const other = room.players.find(({ playerId }) => playerId === (rescue?.targetPlayerId ?? interaction?.targetId))?.name ?? "队友";
    const savingMe = rescue?.targetPlayerId === room.selfPlayerId;

    this.downed.hidden = !self?.downed;
    text(this.downed, savingMe ? "队友正在救你，坚持住" : "你倒下了，等队友来救");

    const look: InteractionLook = { label: "", hint: "", icon: icons.hand, tone: "idle" };
    if (progress) {
      look.progress = Math.max(0, Math.min(1, progress.elapsedMs / Math.max(1, progress.requiredMs)));
      look.tone = rescue ? "help" : "search";
      look.icon = rescue ? icons.rescue : voucher ? icons.voucher : icons.searching;
      if (rescue) {
        look.label = savingMe ? "" : "正在救援 " + other;
        look.hint = savingMe ? "" : "别松手";
      } else {
        look.label = (voucher ? "正在用券搜索" : "正在搜索") + (supply ? interactionLabels[supply.kind] : "补给");
        look.hint = canRescue ? "按住可先救队友" : "再按取消";
      }
    } else if (canRescue) {
      Object.assign(look, { label: "救援 " + other, hint: "按住不放", icon: icons.rescue, tone: "help" });
    } else if (box) {
      Object.assign(look, {
        label: "领取" + supportNames[box.kind],
        hint: (box.kind === "ammo_crate" ? "弹药 +" : "补给券 +") + box.amount,
        icon: icons[box.kind], tone: "help",
      });
    } else if (canSearch && supply) {
      const rule = level?.supplies[supply.supplyId];
      const duration = supply.searchMs ?? rule?.durationMs;
      // An ammo search is scaled by the squad size at the start of the match.
      const amount = !rule ? 0 : supply.kind === "ammo" ? rule.amount * (snapshot.startingPlayers ?? 0)
        : Math.min(rule.amount, Math.max(0, (self?.maxHp ?? 0) - (self?.hp ?? 0)));
      Object.assign(look, {
        label: (voucher ? "用券搜索" : "搜索") + interactionLabels[supply.kind] + (amount ? " +" + amount : ""),
        hint: "点一下" + (duration ? "，" + Number((duration / 1000).toFixed(1)) + " 秒" : ""),
        icon: voucher ? icons.voucher : icons.search, tone: "search",
      });
    } else if (!snapshot.team && interaction && interaction.kind !== "support") {
      look.label = interaction.kind === "rescue" ? "救援 " + other : "补充" + interactionLabels[interaction.kind];
      look.icon = interaction.kind === "rescue" ? icons.rescue : interaction.kind === "medical" ? icons.heal : icons.ammo;
      look.tone = "help";
    }
    this.showAction(look);
  }

  private showMates(mates: readonly Mate[]): void {
    for (const [id, field] of this.rows) {
      if (mates.some((mate) => mate.id === id)) continue;
      field.row.remove();
      this.rows.delete(id);
    }
    for (const mate of mates) {
      let field = this.rows.get(mate.id);
      if (!field) {
        const row = document.createElement("li");
        const face = document.createElement("span");
        const line = document.createElement("p");
        const name = document.createElement("b");
        const state = document.createElement("em");
        const bar = document.createElement("i");
        const detail = document.createElement("span");
        row.dataset.playerId = mate.id;
        face.className = "portrait";
        face.setAttribute("aria-hidden", "true");
        setPortrait(face, mate.classId);
        detail.className = "sr-only";
        bar.setAttribute("aria-hidden", "true");
        line.append(name, state);
        row.append(face, line, bar, detail);
        field = { row, name, state, detail };
        this.rows.set(mate.id, field);
        this.members.append(row);
      }
      const ratio = mate.hp !== undefined && mate.maxHp ? Math.max(0, Math.min(1, mate.hp / mate.maxHp)) : undefined;
      const away = mate.connected === false;
      field.row.className = away ? "away" : mate.downed ? "down" : ratio !== undefined && ratio <= .35 ? "low" : "";
      field.row.style.setProperty("--role", classColor(mate.classId ?? null));
      field.row.style.setProperty("--part", (ratio ?? 0) * 100 + "%");
      text(field.name, mate.name);
      text(field.state, away ? "离线" : mate.downed ? "倒地" : "");
      text(field.detail, [mate.role, mate.hp === undefined ? "" : "生命 " + mate.hp + "/" + mate.maxHp].filter(Boolean).join("，"));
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
    let leveledUp = false;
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
          if (event.playerId === self) leveledUp = true;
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

    // The attribute card already announces a new level.
    if (!message && !leveledUp && earnedXp) {
      message = (localKills ? "个人击杀 +" + localKills + " · " : "队伍击杀 · ") + "经验 +" + earnedXp;
    }
    if (message) this.notify(message);
    return visuals;
  }
}
