import type { createBot } from "../../shared/bots/index.mjs";
import { attributeNames } from "./battle-hud.js";
import { CombatInput } from "./combat-input.js";
import { setupCover } from "./cover.js";
import { GameConnection, serverUrl, type ConnectionState } from "./connection.js";
import { MovementInput } from "./input.js";
import { MatchView } from "./match-view.js";
import type { Vector } from "./model.js";
import {
  classColor, DEFAULT_SERVER, errorText, isResumeToken, isRoomCode, previewClasses, roomLevel,
  type CatalogSkill, type DistrictMap, type MatchPlayer, type MatchState, type RoomCommand, type RoomState, type ServerMessage,
  type UpgradeAttribute,
} from "./protocol.js";
import { skillArt, type SkillArt } from "./support-art.js";
import { setupGallery } from "./gallery.js";
import { StreetPreview, loadPreview } from "./street-preview.js";
import { element, fitStage, setPortrait, text } from "./view.js";

fitStage();
const play = new MatchView(useSkill);
setupGallery(play.actors);
setupCover();
const network = element<HTMLDetailsElement>("network");
const serverAddress = element<HTMLInputElement>("server-address");
const nameField = element<HTMLInputElement>("player-name");
const roomCode = element<HTMLInputElement>("room-code");
const connectButton = element<HTMLButtonElement>("connection-button");
const joinButton = element<HTMLButtonElement>("join-button");
const createButton = element<HTMLButtonElement>("create-button");
const demoButton = element<HTMLButtonElement>("demo-button");
const leaveButton = element<HTMLButtonElement>("leave-button");
const startButton = element<HTMLButtonElement>("start-button");
const backButton = element<HTMLButtonElement>("back-button");
const rolePicker = element<HTMLFieldSetElement>("role-picker");
const roomMembers = element<HTMLUListElement>("room-members");
const noticeLabel = element<HTMLParagraphElement>("status");
const roomRoles = element("role-options");
const classInfo = element("class-info");
const configVersion = element("config-version");

interface SavedSession {
  address: string;
  roomCode: string;
  resumeToken: string;
}

const sessionKey = "longnight.room.session";
const botRequested = new URLSearchParams(window.location.search).get("bot") === "1";
let botScripts: typeof import("../../shared/bots/index.mjs") | null = null;
const botLoadError = "职业脚本加载失败，请用新版 client/serve.mjs 重启网页服务。";
let bot: ReturnType<typeof createBot> | null = null;
let saved = loadSession();
let recovery: { deadline: number; timer: number; awaitingSnapshot: boolean } | null = null;
let connectionState: ConnectionState = "closed";
type LobbyCommand = Extract<RoomCommand, { type: "room.join" | "room.create" }>;
let onConnect: LobbyCommand | undefined;
let room: RoomState | null = null;
let match: MatchState | null = null;
let district: DistrictMap | undefined;
let notice: { text: string; error: boolean } | null = null;
let pending: { id: string; command: RoomCommand["type"]; timer: number } | null = null;
let pendingAllocation: { id: string; timer: number } | null = null;
const pendingSkills = new Map<string, { requestId: string; timer: number }>();
let demo: StreetPreview | null = null;
let loadingDemo = false;
let demoRequest = 0;
let demoTime: number | null = null;

const connection = new GameConnection(
  updateConnection,
  receiveMessage,
  () => {
    notice = { text: "收到无法识别的服务器消息，请核对协议版本。", error: true };
    updateView();
  },
);

const combat = new CombatInput(
  element<HTMLCanvasElement>("scene"),
  {
    fire: element<HTMLButtonElement>("fire-button"),
    look: element<HTMLButtonElement>("look-button"),
    interact: element<HTMLButtonElement>("interact-button"),
  },
  (intent) => {
    if (botScripts && !demo) return;
    play.setAim(intent.fire ? intent.aim : null);
    if (demo) demo.control(intent);
    else if (room?.config) connection.setCombat(intent);
  },
);
const input = new MovementInput(element("joystick"), element("joystick-thumb"), (direction) => {
  if (botScripts && !demo) return;
  if (demo) demo.movement = direction;
  else connection.setMovement(direction);
  combat.face(direction);
});

play.onUpgrade(allocateAttribute);

const radioFields = new Map<string, { field: HTMLInputElement; label: HTMLLabelElement }>();
let choicesVersion: string | null = null;
let skillSheet: SkillArt | undefined;
void skillArt.then(art => {
  skillSheet = art;
  if (room?.phase === "lobby") updateRoles();
});
const initialServer = new URL(DEFAULT_SERVER);
const servedWsPort = document.querySelector<HTMLMetaElement>('meta[name="longnight-ws-port"]')?.content;
if (servedWsPort) initialServer.port = servedWsPort;
if (window.location.hostname) initialServer.hostname = window.location.hostname;
if (window.location.protocol === "https:") initialServer.protocol = "wss:";
const explicitAddress = new URLSearchParams(window.location.search).get("ws");
serverAddress.value = explicitAddress ?? saved?.address ?? initialServer.href;
nameField.value = "玩家" + Math.floor(1000 + Math.random() * 9000);

element<HTMLFormElement>("connection-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (recovery) {
    cancelRecovery();
  } else if (connectionState === "open") {
    connection.disconnect();
  } else {
    try {
      connection.connect(serverAddress.value.trim());
    } catch {
      report("请输入有效的 ws:// 或 wss:// 服务器地址。", true);
    }
  }
});

element<HTMLFormElement>("room-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const code = roomCode.value.trim();
  if (!isRoomCode(code)) {
    report("房号应为 6 位数字。", true);
    roomCode.focus();
    return;
  }
  const name = playerName();
  if (name) enterRoom({ type: "room.join", roomCode: code, name });
});
createButton.addEventListener("click", () => {
  const name = playerName();
  if (name) enterRoom({ type: "room.create", name });
});
rolePicker.addEventListener("change", (event) => {
  if (event.target instanceof HTMLInputElement && radioFields.has(event.target.value)) {
    send({ type: "player.selectClass", classId: event.target.value });
  }
});
startButton.addEventListener("click", () => send({ type: "match.start" }));
leaveButton.addEventListener("click", () => {
  if (recovery) cancelRecovery();
  else send({ type: "room.leave" });
});
demoButton.addEventListener("click", startDemo);

backButton.addEventListener("click", () => {
  if (recovery) {
    cancelRecovery();
  } else if (demo) {
    input.setEnabled(false);
    combat.setEnabled(false);
    window.cancelAnimationFrame(demoRequest);
    demo = null;
    demoTime = null;
    play.clear();
    updateView();
  } else if (room) {
    send({ type: "room.leave" });
  }
});

// A player can enter a room directly with the supplied address, or connect
// manually from the settings panel. Only replay the explicit lobby action.
function enterRoom(command: LobbyCommand): void {
  if (connectionState === "open") return send(command);
  if (connectionState !== "closed" || recovery || pending) return;
  onConnect = command;
  try {
    connection.connect(serverAddress.value.trim());
  } catch {
    onConnect = undefined;
    network.open = true;
    report("请输入有效的 ws:// 或 wss:// 服务器地址。", true);
    serverAddress.focus();
  }
}

document.addEventListener("pointerdown", (event) => {
  if (network.open && event.target instanceof Node && !network.contains(event.target)) network.open = false;
});
network.addEventListener("keydown", (event) => {
  if (event.key === "Escape") network.open = false;
});

function playerName(): string | null {
  const name = nameField.value.trim();
  if (name && !/[\x00-\x1f\x7f]/.test(name) && new TextEncoder().encode(name).length <= 64) return name;
  report("请输入 1–64 字节的玩家名。", true);
  nameField.focus();
  return null;
}

function report(message: string, error: boolean): void {
  notice = { text: message, error };
  updateView();
}

function send(command: RoomCommand): void {
  if (pending) return;
  if (command.type === "room.leave") {
    input.setEnabled(false);
    combat.setEnabled(false);
  }
  const id = connection.request(command);
  if (id === null) {
    report("请先连接服务器。", true);
    return;
  }

  notice = null;
  const timer = window.setTimeout(() => {
    pending = null;
    if (command.type === "room.resume") scheduleRecovery();
    else report("未收到服务器响应，请重试。", true);
  }, 5000);
  pending = { id, command: command.type, timer };
  updateView();
}

function allocateAttribute(stat: UpgradeAttribute): void {
  if (botScripts) return;
  const self = match?.players.find(({ playerId }) => playerId === room?.selfPlayerId);
  const progress = self?.progression;
  const cap = roomLevel(room)?.progression.stats[stat].cap;
  if (!match || match.type === "match.ended" || !progress || self?.downed || recovery ||
      pending || pendingAllocation || progress.unspentPoints < 1 || (cap !== undefined && progress.stats[stat] >= cap)) return;

  const id = connection.request({ type: "player.allocate", stat });
  if (!id) return;
  pendingAllocation = { id, timer: window.setTimeout(() => {
    clearPendingAllocation();
    play.notify("属性分配未收到确认，请重试。");
    updateControls();
  }, 5000) };
  updateControls();
}

function useSkill(skillId: string): void {
  if (botScripts) return;
  const self = localPlayer();
  const skill = self?.activeSkills?.find((entry) => entry.skillId === skillId);
  if (!acceptsMatchInput(self) || skill?.state !== "ready" || skill.blockedReason || pendingSkills.has(skillId)) return;

  const requestId = connection.request({ type: "player.useSkill", skillId });
  if (!requestId) return;
  const timer = window.setTimeout(() => {
    clearPendingSkill(skillId);
    play.notify("支援技能响应超时，请重试。");
    updateControls();
  }, 5000);
  pendingSkills.set(skillId, { requestId, timer });
  updateControls();
}

function clearPendingSkill(skillId: string): void {
  const request = pendingSkills.get(skillId);
  if (request) window.clearTimeout(request.timer);
  pendingSkills.delete(skillId);
}

function clearPendingSkills(): void {
  for (const skillId of pendingSkills.keys()) clearPendingSkill(skillId);
}

function clearPendingAllocation(): void {
  if (pendingAllocation) window.clearTimeout(pendingAllocation.timer);
  pendingAllocation = null;
}

function clearPending(): void {
  if (pending) window.clearTimeout(pending.timer);
  pending = null;
}

function loadSession(): SavedSession | null {
  try {
    const session = JSON.parse(window.sessionStorage.getItem(sessionKey) ?? "null");
    if (session && typeof session.address === "string" && isRoomCode(session.roomCode) &&
        isResumeToken(session.resumeToken)) {
      return { address: serverUrl(session.address), roomCode: session.roomCode, resumeToken: session.resumeToken };
    }
  } catch {
    // A blocked storage provider still permits reconnecting in the current page.
  }
  return null;
}

function remember(session: SavedSession | null): void {
  if (saved?.address === session?.address && saved?.roomCode === session?.roomCode &&
      saved?.resumeToken === session?.resumeToken) return;
  saved = session;
  try {
    if (session) window.sessionStorage.setItem(sessionKey, JSON.stringify(session));
    else window.sessionStorage.removeItem(sessionKey);
  } catch {
    // Keep the current session in memory if sessionStorage cannot be written.
  }
}

function resetRoom(): void {
  bot = null;
  clearPendingAllocation();
  clearPendingSkills();
  room = null;
  match = null;
  district = undefined;
  if (!demo) play.clear();
}

function startRecovery(): void {
  if (!recovery) recovery = { deadline: Date.now() + 60000, timer: 0, awaitingSnapshot: false };
  recovery.awaitingSnapshot = false;
  scheduleRecovery(0);
  updateView();
}

function scheduleRecovery(delay = 900): void {
  if (!recovery) return;
  window.clearTimeout(recovery.timer);
  const timeLeft = recovery.deadline - Date.now();
  if (timeLeft <= 0) {
    finishRecovery("未能在 60 秒内恢复会话，请重新建房或加入。", true);
    return;
  }
  recovery.timer = window.setTimeout(tryRecovery, Math.min(delay, timeLeft));
}

function tryRecovery(): void {
  if (!recovery || !saved) return;
  if (Date.now() >= recovery.deadline) {
    finishRecovery("未能在 60 秒内恢复会话，请重新建房或加入。", true);
    return;
  }
  if (connectionState === "open") {
    send({ type: "room.resume", roomCode: saved.roomCode, resumeToken: saved.resumeToken });
  } else if (connectionState === "closed") {
    try {
      connection.connect(saved.address);
    } catch {
      scheduleRecovery();
    }
  }
}

function clearRecovery(): void {
  if (recovery) window.clearTimeout(recovery.timer);
  recovery = null;
}

function finishRecovery(message: string, error: boolean): void {
  clearRecovery();
  clearPending();
  remember(null);
  resetRoom();
  report(message, error);
}

function cancelRecovery(): void {
  finishRecovery("已取消重连。", false);
  connection.disconnect();
}

function updateConnection(state: ConnectionState, message?: string): void {
  connectionState = state;
  if (state === "closed") {
    onConnect = undefined;
    clearPending();
    clearPendingAllocation();
    clearPendingSkills();
    if (message && saved?.address === connection.address) {
      if (recovery) {
        recovery.awaitingSnapshot = false;
        scheduleRecovery();
        updateView();
      } else {
        startRecovery();
      }
      return;
    }
    resetRoom();
    if (!notice) notice = { text: message ?? "已断开服务器。", error: Boolean(message) };
  } else if (state === "open") {
    network.open = false;
    if (onConnect) {
      const command = onConnect;
      onConnect = undefined;
      send(command);
      return;
    }
    if (recovery) {
      tryRecovery();
      return;
    }
    notice = null;
  } else {
    notice = null;
  }
  updateView();
}

function receiveMessage(message: ServerMessage): void {
  const command = pending && message.requestId === pending.id ? pending.command : null;
  if (command) clearPending();

  switch (message.type) {
    case "error": {
      const failedSkill = [...pendingSkills].find(([, request]) => request.requestId === message.requestId);
      if (failedSkill) {
        clearPendingSkill(failedSkill[0]);
        play.notify(errorText(message));
        updateControls();
        return;
      }
      if (pendingAllocation && pendingAllocation.id === message.requestId) {
        clearPendingAllocation();
        play.notify(errorText(message));
        updateControls();
        return;
      }
      if (command === "room.resume" && recovery) {
        if (message.code === "SESSION_ACTIVE") {
          scheduleRecovery();
          report(errorText(message), true);
        } else {
          finishRecovery(errorText(message), true);
        }
      } else {
        report(errorText(message), true);
      }
      break;
    }
    case "room.state":
      if (message.config && message.configVersion !== message.config.version) {
        report("房间配置版本不一致，请重连。", true);
        return;
      }
      if (room && room.roomCode === message.roomCode && room.configVersion !== message.configVersion) {
        report("服务器更改了已锁定的房间配置版本。", true);
        return;
      }
      room = message;
      if (message.resumeToken) {
        remember({ address: connection.address, roomCode: message.roomCode, resumeToken: message.resumeToken });
      }
      if (command === "room.resume" && recovery) {
        if (message.phase === "lobby") {
          clearRecovery();
          notice = { text: "已恢复原会话。", error: false };
        } else {
          recovery.awaitingSnapshot = true;
          recovery.timer = window.setTimeout(() => {
            finishRecovery("恢复请求已响应，未收到对局快照。", true);
            connection.disconnect();
          }, 5000);
        }
      }
      if (match) play.show(match, message, district, false);
      updateView();
      break;
    case "room.left":
      if (room?.roomCode !== message.roomCode) return;
      remember(null);
      resetRoom();
      report("已离开房间。", false);
      break;
    case "player.allocated": {
      if (!match || !room || message.roomCode !== room.roomCode || message.playerId !== room.selfPlayerId ||
          match.type === "match.ended") return;
      if (pendingAllocation?.id === message.requestId) clearPendingAllocation();
      const { progression, damage, maxHp, moveSpeed } = message;
      match = { ...match, players: match.players.map((player) => player.playerId === message.playerId
        ? { ...player, progression, damage, maxHp, moveSpeed }
        : player) };
      updateControls();
      play.show(match, room, district, false);
      const effective = { firepower: "伤害 " + damage, vitality: "生命上限 " + maxHp,
        mobility: "移速 " + Math.round(moveSpeed) };
      play.notify(attributeNames[message.stat] + "＋1 · " + effective[message.stat]);
      break;
    }
    case "player.skillUsed": {
      if (!room || !match || match.type === "match.ended" || message.roomCode !== room.roomCode ||
          message.playerId !== room.selfPlayerId) return;
      const request = pendingSkills.get(message.skillId);
      if (request?.requestId === message.requestId) clearPendingSkill(message.skillId);
      const remainingMs = Math.max(0, message.readyAtMs - match.elapsedMs);
      match = { ...match, players: match.players.map((player) => player.playerId === message.playerId ? {
        ...player,
        activeSkills: player.activeSkills?.map((skill) => skill.skillId === message.skillId ? {
          ...skill, readyAtMs: message.readyAtMs, remainingMs,
          usesRemaining: message.usesRemaining === undefined ? skill.usesRemaining : message.usesRemaining,
          state: message.usesRemaining === 0 ? "exhausted" : remainingMs > 0 ? "cooldown" : "ready",
          blockedReason: null,
        } : skill),
      } : player) };
      updateControls();
      break;
    }
    case "match.started":
    case "match.state":
    case "match.ended":
      receiveMatch(message);
      break;
  }
}

function receiveMatch(snapshot: MatchState): void {
  if (!room || room.roomCode !== snapshot.roomCode || (match && snapshot.tick < match.tick)) return;
  if (room.configVersion !== snapshot.configVersion) {
    report("对局快照的配置版本与房间不一致。", true);
    return;
  }
  const resumed = Boolean(recovery?.awaitingSnapshot);
  if (resumed) {
    clearRecovery();
    notice = null;
  }
  const changedPhase = !match || resumed || (snapshot.type === "match.ended" && match.type !== "match.ended");
  const showEvents = !match || snapshot.tick !== match.tick;
  match = snapshot;
  if (snapshot.type === "match.ended") {
    clearPendingAllocation();
    clearPendingSkills();
  }
  if (snapshot.map) district = snapshot.map;
  if (changedPhase) updateView();
  else updateControls();
  play.show(snapshot, room, district, showEvents);
  if (botScripts && room.config && connectionState === "open" && !recovery && pending?.command !== "room.leave") {
    if (!bot || snapshot.type === "match.started") {
      const ownClass = room.players.find(p => p.playerId === room?.selfPlayerId)?.classId;
      bot = ownClass && botScripts.botClasses.includes(ownClass) ? botScripts.createBot(room) : null;
    }
    for (const command of bot?.step(snapshot) ?? []) {
      connection.sendBotInput(command);
      if (command.type === "player.fire") play.setAim(command.held ? { x: command.dx, y: command.dy } : null);
    }
    if (!acceptsMatchInput(localPlayer())) play.setAim(null);
  }
}

function menuHint(): string {
  if (recovery) return "正在恢复房间和角色…";
  if (pending) return "等待服务器响应…";
  if (!room) {
    if (connectionState === "connecting") return "正在连接服务器…";
    return connectionState === "open" ? "已连接服务器。" : "";
  }
  if (room.phase !== "lobby") return "正在进入对局…";
  if (room.players.length < 2) return "至少需要 2 名玩家。";
  if (room.players.some((player) => !player.classId)) return "所有玩家选好职业后可以开局。";
  return room.hostPlayerId === room.selfPlayerId ? "" : "等待房主开局。";
}

function updateView(): void {
  const inGame = Boolean(demo || match);
  const online = connectionState === "open";
  const busy = Boolean(pending || recovery || loadingDemo);
  element("menu").hidden = inGame;
  element("menu").classList.toggle("in-room", Boolean(room));
  network.hidden = Boolean(room);
  network.dataset.state = connectionState;
  text(element("network-label"), recovery ? "正在重连" : online ? "已连接" :
    connectionState === "connecting" ? "连接中" : "联机设置");
  element("game").hidden = !inGame;
  element("rotate-hint").hidden = !inGame;
  element("entry-view").hidden = Boolean(room);
  element("room-view").hidden = !room;
  text(element("room-number"), room?.roomCode ?? "");
  const level = roomLevel(room);
  const levelInfo = element("level-info");
  levelInfo.hidden = !level;
  text(levelInfo, level ? level.name + " · " + level.durationMs / 60000 + " 分钟 · " + level.waves.length + " 波" : "");

  serverAddress.disabled = connectionState !== "closed" || busy;
  connectButton.disabled = !recovery && (connectionState === "connecting" || Boolean(pending));
  text(connectButton, recovery ? "取消重连" : online ? "断开" : "连接");
  joinButton.disabled = createButton.disabled = busy || connectionState === "connecting";
  nameField.disabled = roomCode.disabled = demoButton.disabled = busy || Boolean(onConnect);
  leaveButton.disabled = Boolean(pending && !recovery);
  text(leaveButton, recovery ? "取消重连" : "离开房间");
  backButton.disabled = Boolean(pending && !recovery);
  text(backButton, recovery ? "取消重连" : "返回大厅");
  rolePicker.disabled = !room || !online || room.phase !== "lobby" || busy;
  startButton.disabled = !room || !online || room.hostPlayerId !== room.selfPlayerId ||
    room.phase !== "lobby" || room.players.length < 2 || room.players.some((player) => !player.classId) || busy;

  updateRoles();
  updateControls();
  const hint = notice?.text ?? menuHint();
  const botHint = botScripts ? "开局后由职业机器人操作。" : botLoadError;
  text(noticeLabel, botRequested && !inGame ? [hint, botHint].filter(Boolean).join(" ") : hint);
  noticeLabel.dataset.error = String(notice?.error ?? false);
  text(element("game-notice"), inGame && recovery ? "连接中断，正在恢复原角色…"
    : inGame && pending?.command === "room.leave" ? "正在离开房间…"
    : inGame && !demo && notice?.error ? notice.text : inGame && botRequested && !botScripts ? botLoadError : "");
}

function localPlayer(): MatchPlayer | undefined {
  return match?.players.find(({ playerId }) => playerId === room?.selfPlayerId);
}

function acceptsMatchInput(self: MatchPlayer | undefined): boolean {
  return Boolean(match && self && !self.downed && self.connected !== false &&
    match.type !== "match.ended" && connectionState === "open" && !recovery &&
    pending?.command !== "room.leave");
}

function updateControls(): void {
  const self = localPlayer();
  const networkInput = acceptsMatchInput(self);
  connection.enableInput(networkInput);
  input.setEnabled(Boolean(demo) || networkInput);
  combat.setEnabled(Boolean(demo) || networkInput, Boolean(demo || (match && district?.vision)));
  if (self?.facing) combat.face(self.facing);
  play.setProgression(self, !pendingAllocation && networkInput, roomLevel(room));
  play.setSupport(room, match, self, networkInput, pendingSkills);
}

function updateRoles(): void {
  const choices = room?.config?.classes ?? previewClasses;
  const version = room?.config?.version ?? "preview";
  if (choicesVersion !== version) {
    choicesVersion = version;
    roomRoles.textContent = "";
    radioFields.clear();
    for (const choice of choices) {
      const label = document.createElement("label");
      const field = document.createElement("input");
      const name = document.createElement("span");
      field.type = "radio";
      field.name = "character-class";
      field.value = choice.id;
      name.textContent = choice.name;
      const portrait = document.createElement("span");
      portrait.className = "portrait";
      portrait.setAttribute("aria-hidden", "true");
      setPortrait(portrait, choice.id);
      label.style.setProperty("--role", classColor(choice.id));
      label.append(field, portrait, name);
      roomRoles.append(label);
      radioFields.set(choice.id, { field, label });
    }
  }

  const selfClass = room?.players.find((player) => player.playerId === room?.selfPlayerId)?.classId;
  radioFields.forEach(({ field, label }, id) => {
    field.checked = id === selfClass;
    label.classList.toggle("selected", field.checked);
  });

  roomMembers.textContent = "";
  for (const player of room?.players ?? []) {
    const row = document.createElement("li");
    const name = document.createElement("span");
    const info = document.createElement("span");
    name.textContent = player.name + (player.playerId === room?.selfPlayerId ? " · 你" : "");
    const label = player.classId ? choices.find(({ id }) => id === player.classId)?.name ?? player.classId : "待选职业";
    const tags = [label, player.playerId === room?.hostPlayerId ? "房主" : "", player.connected === false ? "离线" : ""];
    info.textContent = tags.filter(Boolean).join(" · ");
    if (player.classId) row.style.setProperty("--role", classColor(player.classId));
    const portrait = document.createElement("span");
    portrait.className = "portrait";
    portrait.setAttribute("aria-hidden", "true");
    setPortrait(portrait, player.classId ?? undefined);
    name.prepend(portrait);
    row.append(name, info);
    roomMembers.append(row);
  }

  for (let n = room?.players.length ?? 4; n < 4; n++) {
    const slot = document.createElement("li");
    slot.className = "vacant";
    slot.setAttribute("aria-hidden", "true");
    slot.textContent = "等待加入";
    roomMembers.append(slot);
  }

  element("build-info").hidden = configVersion.hidden = room?.configVersion === undefined;
  text(configVersion, room?.configVersion === undefined ? "" : "配置 " + room.configVersion);

  const selected = room?.config?.classes.find(({ id }) => id === selfClass);
  classInfo.hidden = !selected;
  classInfo.textContent = "";
  if (!selected) return;
  const description = document.createElement("p");
  const stats = document.createElement("p");
  description.textContent = selected.description;
  stats.className = "role-stats";
  stats.textContent = "生命 " + selected.maxHp + " · 移速 " + selected.moveSpeed + "/秒 · 初始弹药 " + selected.startingAmmo +
    (selected.visionRange === undefined ? "" : " · 视距 " + selected.visionRange);
  classInfo.append(description, stats);
  for (const id of selected.skillIds) {
    const skill = room?.config?.skills.find((entry) => entry.id === id);
    if (!skill) continue;
    const row = document.createElement("p");
    const heading = document.createElement("strong");
    heading.textContent = skill.name;
    const column = skillSheet?.icons[id];
    if (skillSheet && typeof column === "number") {
      const icon = document.createElement("span");
      icon.setAttribute("aria-hidden", "true");
      row.className = "skill-row";
      icon.className = "skill-icon";
      icon.style.setProperty("--columns", String(skillSheet.size[0] / skillSheet.cell[0]));
      icon.style.setProperty("--column", String(column));
      row.append(icon);
    }
    const values = document.createElement("small");
    values.textContent = skillParams(skill);
    row.append(heading, " · " + skill.description, values);
    classInfo.append(row);
  }
}

function skillParams({ params }: CatalogSkill): string {
  const labels: Readonly<Record<string, string>> = {
    damage: "伤害", ammoCost: "耗弹", range: "射程", cooldownMs: "冷却",
    durationMs: "持续", bonusDamage: "额外伤害", lockoutMs: "打断", speedMultiplier: "剩余移速",
    healAmount: "治疗", radius: "范围", pickupRange: "领取范围", ammoAmount: "弹药",
    voucherAmount: "补给券", teamVoucherCap: "队伍券上限", usesPerMatch: "每局次数",
  };
  const values = Object.entries(params)
    .filter((entry): entry is [string, number] =>
      typeof entry[1] === "number" && Object.prototype.hasOwnProperty.call(labels, entry[0]))
    .map(([key, value]) => {
      const unit = key.endsWith("Ms") ? value / 1000 + "秒" :
        key === "speedMultiplier" ? Math.round(value * 100) + "%" : String(value);
      return labels[key] + " " + unit;
    });
  return values.join(" · ");
}

async function startDemo(): Promise<void> {
  if (demo || loadingDemo || room || pending || recovery) return;
  loadingDemo = true;
  updateView();
  try {
    const data = await loadPreview();
    demo = new StreetPreview(data, nameField.value.trim() || "玩家");
    combat.face(demo.player.facing!);
    play.showDemo(demo.frame, demo.role.name);
    demoRequest = window.requestAnimationFrame(advanceDemo);
    notice = null;
  } catch {
    demo = null;
    notice = { text: "街区预览加载失败，请检查客户端服务和本地配置。", error: true };
  } finally {
    loadingDemo = false;
    updateView();
  }
}

function advanceDemo(now: number): void {
  if (!demo) return;
  if (demoTime === null || now - demoTime >= 30) {
    const seconds = demoTime === null ? 0 : Math.min((now - demoTime) / 1000, 0.05);
    demoTime = now;
    const effects = demo.advance(now, seconds);
    play.showDemo(demo.frame, demo.role.name, effects);
  }
  demoRequest = window.requestAnimationFrame(advanceDemo);
}

async function startClient(): Promise<void> {
  if (botRequested) {
    connectButton.disabled = true;
    demoButton.disabled = true;
    botScripts = await import("../../shared/bots/index.mjs").catch(() => null);
  }
  updateView();
  play.clear();
  if (!saved && !botRequested) {
    const params = new URLSearchParams(location.search);
    if (params.has("guide")) element("guide-button").click();
    else if (params.get("demo") === "1") await startDemo();
  }
  if (saved) {
    try {
      if (serverUrl(serverAddress.value) === saved.address) startRecovery();
    } catch {
      // The connection form displays validation for a malformed override.
    }
  }
}

void startClient();
