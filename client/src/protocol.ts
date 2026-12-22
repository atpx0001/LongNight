import type { Vector, WorldSize } from "./model.js";

export const DEFAULT_SERVER = "ws://127.0.0.1:8765/ws";

export const previewClasses = [
  { id: "assault", name: "突击手" },
  { id: "sniper", name: "狙击手" },
  { id: "gunner", name: "火力手" },
  { id: "medic", name: "医疗兵" },
  { id: "engineer", name: "工程兵" },
  { id: "commander", name: "指挥官" },
];

const colors: Readonly<Record<string, string>> = {
  assault: "#ffa389",
  sniper: "#93baff",
  gunner: "#efb673",
  medic: "#83f1b0",
  engineer: "#ff9c3f",
  commander: "#53f1de",
};

export function classColor(classId: string | null): string {
  return classId && Object.prototype.hasOwnProperty.call(colors, classId) ? colors[classId] : "#c6d0cc";
}

interface CatalogItem {
  id: string;
  name: string;
  description: string;
}

export interface CatalogClass extends CatalogItem {
  maxHp: number;
  moveSpeed: number;
  startingAmmo: number;
  skillIds: string[];
  visionRange?: number;
}

interface CatalogEnemy extends CatalogItem {
  maxHp: number;
  moveSpeed: number;
  hitRadius: number;
  skillIds: string[];
}

export interface CatalogSkill extends CatalogItem {
  kind: "active" | "passive";
  effectType: string;
  params: Record<string, number | boolean | string | Record<string, number>>;
}

export interface CatalogLevel extends CatalogItem {
  durationMs: number;
  maxAlivePerPlayer: number;
  waves: {
    startsAtMs: number;
    warningAtMs: number;
    sides: ArrivalSide[];
    batches: { atMs: number; groups: { enemyId: string; side: ArrivalSide; baseCount: number; extraPerPlayer: number }[] }[];
  }[];
  progression: {
    thresholds: number[];
    stats: Record<UpgradeAttribute, { cap: number; flatBonus?: number; rateBonus?: number }>;
  };
  supplies: Record<string, { range: number; durationMs: number; cooldownMs: number; amount: number }>;
}

interface RoomConfig {
  version: string;
  classes: CatalogClass[];
  enemies: CatalogEnemy[];
  skills: CatalogSkill[];
  levels?: CatalogLevel[];
}

interface RoomPlayer {
  playerId: string;
  name: string;
  classId: string | null;
  connected?: boolean;
}

interface MessageBase {
  requestId?: string;
}

export interface RoomState extends MessageBase {
  type: "room.state";
  roomCode: string;
  selfPlayerId: string;
  hostPlayerId: string;
  phase: "lobby" | "running" | "ended";
  levelId?: string;
  players: RoomPlayer[];
  resumeToken?: string;
  configVersion?: string;
  config?: RoomConfig;
}

export interface Rescue {
  targetPlayerId: string;
  elapsedMs: number;
  requiredMs: number;
}

export type UpgradeAttribute = "firepower" | "vitality" | "mobility";

export interface Progression {
  level: number;
  xp: number;
  nextLevelXp: number | null;
  unspentPoints: number;
  kills: number;
  stats: Record<UpgradeAttribute, number>;
}

export interface SearchProgress {
  supplyId: string;
  startedAtMs: number;
  elapsedMs: number;
  requiredMs: number;
  useVoucher?: boolean;
}

export type SearchCancelReason = "cancelled" | "out_of_range" | "damaged" | "offline" | "taken" | "rescue" | "no_voucher";

export type SupplyKind = "ammo" | "medical";
export type ArrivalSide = "west" | "east";

interface Interaction {
  kind: "rescue" | "support" | SupplyKind;
  targetId: string;
}

export type SkillBlock = "no_heal_target" | "voucher_capacity" | "max_active" | "downed" | "offline" | "invalid_position";

export interface ActiveSkill {
  skillId: string;
  readyAtMs: number;
  remainingMs: number;
  state: "ready" | "cooldown" | "exhausted";
  usesRemaining?: number | null;
  blockedReason?: SkillBlock | null;
}

export interface SlowField extends Vector {
  fieldId: string;
  ownerPlayerId: string | null;
  skillId: string;
  radius: number;
  speedMultiplier: number;
  expiresAtMs: number;
}

export type SupportKind = "ammo_crate" | "supply_crate";

export interface SupportObject extends Vector {
  supportId: string;
  ownerPlayerId: string | null;
  skillId: string;
  kind: SupportKind;
  state: "waiting" | "available" | "claimed";
  pickupRange: number;
  availableAtMs: number;
  expiresAtMs: number;
  claimedAtMs: number | null;
  claimedByPlayerId: string | null;
  amount: number;
  waitingReason?: "voucher_capacity" | null;
}

export interface MatchPlayer extends Vector {
  playerId: string;
  classId?: string;
  hp?: number;
  maxHp?: number;
  ammo?: number;
  downed?: boolean;
  connected?: boolean;
  rescue?: Rescue | null;
  search?: SearchProgress | null;
  progression?: Progression;
  activeSkills?: ActiveSkill[];
  damage?: number;
  moveSpeed?: number;
  facing?: Vector;
  visionRange?: number;
  interaction?: Interaction | null;
}

export interface MapRectangle extends Vector, WorldSize {
  id: string;
}

export interface SupplySite extends Vector {
  supplyId: string;
  kind: SupplyKind;
}

export interface Entry extends Vector {
  side: ArrivalSide;
}

interface DistrictGrid {
  columns: number;
  rows: number;
  tileSize: number;
  chunkSize: number;
}

export interface DistrictMap {
  id: string;
  garage: MapRectangle;
  door: MapRectangle;
  walls: MapRectangle[];
  passages?: MapRectangle[];
  roads?: MapRectangle[];
  grid?: DistrictGrid;
  vision?: { halfAngleDeg: number };
  supplies: SupplySite[];
  entries: Entry[];
  playerRadius: number;
  enemyRadius: number;
}

export interface DoorState {
  id: string;
  closed: boolean;
  hitsRemaining: number;
}

export interface SupplyState extends SupplySite {
  availableAtMs: number;
  remainingMs: number;
  searchMs?: number;
  voucherAvailable?: boolean;
  active?: boolean;
}

export interface AmmoWaypoint extends Vector {
  supplyId: string;
  side: ArrivalSide;
}

export interface EnemyAction {
  kind: "melee" | "heavy" | "charge";
  phase: "windup" | "active";
  skillId: string;
  startedAtMs: number;
  endsAtMs: number;
  targetPlayerId: string | null;
  doorId: string | null;
  from?: Vector | null;
  to?: Vector | null;
  radius?: number;
}

export interface MatchEnemy extends Vector {
  enemyId: string;
  kindId: string;
  hp: number;
  maxHp: number;
  markedUntilMs: number;
  slowedUntilMs: number;
  slowMultiplier: number;
  targetPlayerId?: string | null;
  source?: "preplaced" | "wandering" | "wave";
  state?: "dormant" | "active";
  action?: EnemyAction | null;
  swing?: {
    skillId?: string;
    targetPlayerId: string | null;
    doorId: string | null;
    startedAtMs?: number;
    resolvesAtMs: number;
  } | null;
}

export interface Wave {
  number: number;
  side: ArrivalSide;
  startsAtMs: number;
  planned: number;
  spawned: number;
  batches?: number;
  spawnedBatches?: number;
  alive?: number;
  queued?: number;
  sides?: ArrivalSide[];
}

export interface WaveWarning {
  wave: number;
  side: ArrivalSide;
  sides?: ArrivalSide[];
  spawnsAtMs: number;
}

export type MatchEvent =
  | { type: "shot"; playerId: string; skillId: string; enemyId: string | null; damage: number; from: Vector; to: Vector;
      blocked?: boolean; bonusDamage?: number }
  | { type: "emptyAmmo"; playerId: string; skillId: string }
  | { type: "enemyAttack"; enemyId: string; skillId: string; playerId: string; damage: number; attackKind?: EnemyAction["kind"] }
  | { type: "enemySwingMiss"; enemyId: string; skillId: string; attackKind?: EnemyAction["kind"] }
  | { type: "enemyInterrupted"; enemyId: string; skillId: string; playerId: string; untilMs: number }
  | { type: "doorHit"; enemyId: string; doorId: string; hitsRemaining: number }
  | { type: "supplyUsed"; playerId: string; supplyId: string; amount?: number;
      usedVoucher?: boolean; teamSupplyVouchers?: number }
  | { type: "skillCast"; playerId: string; skillId: string; x: number; y: number }
  | { type: "skillHealed"; playerId: string; skillId: string; targetPlayerId: string; amount: number }
  | { type: "supportClaimed"; playerId: string; supportId: string; kind: SupportKind;
      amount: number; teamSupplyVouchers: number }
  | { type: "revived"; playerId: string; targetPlayerId: string }
  | { type: "enemyKilled"; enemyId: string; kindId: string; killerPlayerId: string; xpPerPlayer: number }
  | { type: "levelUp"; playerId: string; level: number; unspentPoints: number }
  | { type: "searchStarted"; playerId: string; supplyId: string }
  | { type: "searchCancelled"; playerId: string; supplyId: string; reason: SearchCancelReason };

interface MatchPressure {
  nearbyEmptyMs: number;
  longestNearbyEmptyMs: number;
  noActiveEnemiesMs: number;
  firstNearbyAtMs?: number | null;
  uniqueNearbyEnemies?: number;
}

export interface MatchResult {
  outcome: "win" | "loss";
  reason: "dawn" | "team_down" | "team_left";
  teamKills?: number;
  wavesCleared?: number;
  searchesCompleted?: number;
  players?: { playerId: string; progression: Progression }[];
  pressure?: MatchPressure;
}

export interface TeamMember {
  playerId: string;
  classId: string;
  connected: boolean;
  hp: number;
  maxHp: number;
  downed: boolean;
}

export interface MatchState extends MessageBase {
  type: "match.started" | "match.state" | "match.ended";
  roomCode: string;
  tick: number;
  levelId?: string;
  durationMs?: number;
  teamKills?: number;
  searchesCompleted?: number;
  maxAliveEnemies?: number;
  reinforcementAlive?: number;
  activeEnemies?: number;
  queuedSpawns?: number;
  elapsedMs: number;
  remainingMs: number;
  world: WorldSize;
  players: MatchPlayer[];
  team?: TeamMember[];
  configVersion?: string;
  map?: DistrictMap;
  enemies?: MatchEnemy[];
  door?: DoorState | null;
  supplies?: SupplyState[];
  ammoWaypoint?: AmmoWaypoint;
  slowFields?: SlowField[];
  supportObjects?: SupportObject[];
  teamSupplyVouchers?: number;
  teamSupplyVoucherCap?: number;
  startingPlayers?: number;
  waves?: Wave[];
  warning?: WaveWarning | null;
  wanderingSpawned?: number;
  events?: MatchEvent[];
  result?: MatchResult | null;
}

interface RoomLeft extends MessageBase {
  type: "room.left";
  roomCode: string;
}

export interface ServerError extends MessageBase {
  type: "error";
  code: string;
  message: string;
  file?: string;
  field?: string;
}

export interface PlayerAllocated extends MessageBase {
  type: "player.allocated";
  roomCode: string;
  playerId: string;
  stat: UpgradeAttribute;
  progression: Progression;
  damage: number;
  maxHp: number;
  moveSpeed: number;
}

export interface PlayerSkillUsed extends MessageBase {
  type: "player.skillUsed";
  requestId: string;
  roomCode: string;
  playerId: string;
  skillId: string;
  readyAtMs: number;
  usesRemaining?: number | null;
  fieldId?: string;
  supportId?: string;
  targetPlayerId?: string;
  amount?: number;
}

export type ServerMessage = RoomState | MatchState | RoomLeft | ServerError | PlayerAllocated | PlayerSkillUsed;

export type RoomCommand =
  | { type: "room.create"; name: string }
  | { type: "room.join"; roomCode: string; name: string }
  | { type: "player.selectClass"; classId: string }
  | { type: "match.start" }
  | { type: "player.allocate"; stat: UpgradeAttribute }
  | { type: "player.useSkill"; skillId: string }
  | { type: "room.resume"; roomCode: string; resumeToken: string }
  | { type: "room.leave" };

export function isRoomCode(value: unknown): value is string {
  return typeof value === "string" && /^[0-9]{6}$/.test(value);
}

export function isResumeToken(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{32}$/i.test(value);
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function nonNegative(value: unknown): value is number {
  return finite(value) && value >= 0;
}

function positive(value: unknown): value is number {
  return finite(value) && value > 0;
}

function boolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function array<T>(value: unknown, item: (entry: unknown) => entry is T): value is T[] {
  return Array.isArray(value) && value.every(item);
}

function optional(value: unknown, check: (entry: unknown) => boolean): boolean {
  return value === undefined || check(value);
}

function nullable(value: unknown, check: (entry: unknown) => boolean): boolean {
  return value === null || check(value);
}

function point(value: unknown): value is Vector {
  return object(value) && finite(value.x) && finite(value.y);
}

function size(value: unknown): value is WorldSize {
  return object(value) && positive(value.width) && positive(value.height);
}

function rectangle(value: unknown): value is MapRectangle {
  return object(value) && isString(value.id) && point(value) && size(value);
}

function side(value: unknown): value is ArrivalSide {
  return value === "west" || value === "east";
}

function supplyKind(value: unknown): value is SupplyKind {
  return value === "ammo" || value === "medical";
}

function site(value: unknown): value is SupplySite {
  return object(value) && isString(value.supplyId) && supplyKind(value.kind) && point(value);
}

function supply(value: unknown): value is SupplyState {
  return object(value) && nonNegative(value.availableAtMs) && nonNegative(value.remainingMs) &&
    optional(value.searchMs, positive) && optional(value.voucherAvailable, boolean) &&
    optional(value.active, boolean) && site(value);
}

function ammoWaypoint(value: unknown): value is AmmoWaypoint {
  return object(value) && isString(value.supplyId) && side(value.side) && point(value);
}

function entry(value: unknown): value is Entry {
  return object(value) && side(value.side) && point(value);
}

function grid(value: unknown): value is DistrictGrid {
  return object(value) && positive(value.columns) && Number.isSafeInteger(value.columns) &&
    positive(value.rows) && Number.isSafeInteger(value.rows) &&
    positive(value.tileSize) && positive(value.chunkSize) && Number.isSafeInteger(value.chunkSize);
}

function map(value: unknown): value is DistrictMap {
  return object(value) && isString(value.id) && rectangle(value.garage) && rectangle(value.door) &&
    array(value.walls, rectangle) && array(value.supplies, site) &&
    array(value.entries, entry) && positive(value.playerRadius) && positive(value.enemyRadius) &&
    optional(value.grid, grid) && optional(value.roads, (items) => array(items, rectangle)) &&
    optional(value.passages, (items) => array(items, rectangle)) &&
    optional(value.vision, (vision) => object(vision) && positive(vision.halfAngleDeg) && vision.halfAngleDeg < 180);
}

function catalogItem(value: Record<string, unknown>): boolean {
  return isString(value.id) && isString(value.name) && isString(value.description);
}

function catalogClass(value: unknown): value is CatalogClass {
  return object(value) && catalogItem(value) && positive(value.maxHp) && positive(value.moveSpeed) &&
    nonNegative(value.startingAmmo) && array(value.skillIds, isString) && optional(value.visionRange, positive);
}

function catalogEnemy(value: unknown): value is CatalogEnemy {
  return object(value) && catalogItem(value) && positive(value.maxHp) && positive(value.moveSpeed) &&
    positive(value.hitRadius) && array(value.skillIds, isString);
}

function catalogSkill(value: unknown): value is CatalogSkill {
  return object(value) && catalogItem(value) && (value.kind === "active" || value.kind === "passive") &&
    isString(value.effectType) && object(value.params) && Object.values(value.params).every((entry) =>
      finite(entry) || boolean(entry) || isString(entry) || (object(entry) && Object.values(entry).every(finite)));
}

function catalogLevel(value: unknown): value is CatalogLevel {
  if (!object(value) || !catalogItem(value) || !positive(value.durationMs) ||
      !positive(value.maxAlivePerPlayer) || !object(value.progression) ||
      !object(value.progression.stats) || !object(value.supplies)) return false;
  const stats = value.progression.stats;
  return Array.isArray(value.waves) && value.waves.every((wave) => object(wave) &&
    nonNegative(wave.startsAtMs) && nonNegative(wave.warningAtMs) && array(wave.sides, side) &&
    Array.isArray(wave.batches) && wave.batches.every((batch) => object(batch) &&
      nonNegative(batch.atMs) && Array.isArray(batch.groups) && batch.groups.every((group) =>
        object(group) && isString(group.enemyId) && side(group.side) &&
        nonNegative(group.baseCount) && nonNegative(group.extraPerPlayer)))) &&
    array(value.progression.thresholds, positive) &&
    (["firepower", "vitality", "mobility"] as const).every((attribute) => {
      const rule = stats[attribute];
      return object(rule) && nonNegative(rule.cap);
    }) &&
    Object.values(value.supplies).every((entry) => object(entry) && positive(entry.range) &&
      positive(entry.durationMs) && nonNegative(entry.cooldownMs) && positive(entry.amount));
}

function roomConfig(value: unknown): value is RoomConfig {
  return object(value) && isString(value.version) && array(value.classes, catalogClass) &&
    array(value.enemies, catalogEnemy) && array(value.skills, catalogSkill) &&
    optional(value.levels, (levels) => array(levels, catalogLevel));
}

export function roomLevel(room: RoomState | null): CatalogLevel | undefined {
  return room?.config?.levels?.find((level) => level.id === room.levelId);
}

function roomPlayer(value: unknown): value is RoomPlayer {
  return object(value) && isString(value.playerId) && isString(value.name) &&
    nullable(value.classId, isString) && optional(value.connected, boolean);
}

function rescue(value: unknown): value is Rescue {
  return object(value) && isString(value.targetPlayerId) &&
    nonNegative(value.elapsedMs) && positive(value.requiredMs);
}

function interaction(value: unknown): value is Interaction {
  return object(value) && (value.kind === "rescue" || value.kind === "support" || supplyKind(value.kind)) && isString(value.targetId);
}

function upgradeAttribute(value: unknown): value is UpgradeAttribute {
  return value === "firepower" || value === "vitality" || value === "mobility";
}

function searchReason(value: unknown): value is SearchCancelReason {
  return value === "cancelled" || value === "out_of_range" || value === "damaged" ||
    value === "offline" || value === "taken" || value === "rescue" || value === "no_voucher";
}

function progression(value: unknown): value is Progression {
  if (!object(value) || !object(value.stats)) return false;
  const { firepower, vitality, mobility } = value.stats;
  return positive(value.level) && nonNegative(value.xp) && nullable(value.nextLevelXp, positive) &&
    nonNegative(value.unspentPoints) && nonNegative(value.kills) &&
    nonNegative(firepower) && nonNegative(vitality) && nonNegative(mobility);
}

function search(value: unknown): value is SearchProgress {
  return object(value) && isString(value.supplyId) && nonNegative(value.startedAtMs) &&
    nonNegative(value.elapsedMs) && positive(value.requiredMs) && optional(value.useVoucher, boolean);
}

function skillBlock(value: unknown): value is SkillBlock {
  return value === "no_heal_target" || value === "voucher_capacity" || value === "max_active" ||
    value === "downed" || value === "offline" || value === "invalid_position";
}

function activeSkill(value: unknown): value is ActiveSkill {
  return object(value) && isString(value.skillId) && nonNegative(value.readyAtMs) &&
    nonNegative(value.remainingMs) && (value.state === "ready" || value.state === "cooldown" || value.state === "exhausted") &&
    optional(value.usesRemaining, (part) => nullable(part, nonNegative)) &&
    optional(value.blockedReason, (part) => nullable(part, skillBlock));
}

function slowField(value: unknown): value is SlowField {
  return object(value) && isString(value.fieldId) && nullable(value.ownerPlayerId, isString) &&
    isString(value.skillId) && positive(value.radius) && positive(value.speedMultiplier) &&
    nonNegative(value.expiresAtMs) && point(value);
}

function supportKind(value: unknown): value is SupportKind {
  return value === "ammo_crate" || value === "supply_crate";
}

function supportObject(value: unknown): value is SupportObject {
  return object(value) && isString(value.supportId) && nullable(value.ownerPlayerId, isString) &&
    isString(value.skillId) && supportKind(value.kind) &&
    (value.state === "waiting" || value.state === "available" || value.state === "claimed") &&
    positive(value.pickupRange) && nonNegative(value.availableAtMs) && nonNegative(value.expiresAtMs) &&
    nullable(value.claimedAtMs, nonNegative) && nullable(value.claimedByPlayerId, isString) &&
    nonNegative(value.amount) && optional(value.waitingReason, (part) => part === null || part === "voucher_capacity") &&
    point(value);
}

function attackKind(value: unknown): value is EnemyAction["kind"] {
  return value === "melee" || value === "charge" || value === "heavy";
}

function enemyAction(value: unknown): value is EnemyAction {
  if (!object(value) || !isString(value.skillId) || !nonNegative(value.startedAtMs) ||
      !nonNegative(value.endsAtMs) || !nullable(value.targetPlayerId, isString) ||
      !nullable(value.doorId, isString)) return false;
  if (value.kind === "charge") {
    return (value.phase === "windup" || value.phase === "active") &&
      optional(value.from, (from) => nullable(from, point)) && optional(value.to, (to) => nullable(to, point)) &&
      optional(value.radius, positive);
  }
  return (value.kind === "melee" || value.kind === "heavy") && value.phase === "windup";
}

function matchPlayer(value: unknown): value is MatchPlayer {
  return object(value) && isString(value.playerId) &&
    optional(value.classId, isString) && optional(value.hp, nonNegative) &&
    optional(value.maxHp, positive) && optional(value.ammo, nonNegative) &&
    optional(value.downed, boolean) && optional(value.connected, boolean) &&
    optional(value.rescue, (entry) => nullable(entry, rescue)) &&
    optional(value.search, (entry) => nullable(entry, search)) &&
    optional(value.progression, progression) && optional(value.damage, nonNegative) &&
    optional(value.moveSpeed, positive) && optional(value.facing, point) && optional(value.visionRange, positive) &&
    optional(value.activeSkills, (skills) => array(skills, activeSkill)) &&
    optional(value.interaction, (entry) => nullable(entry, interaction)) && point(value);
}

function enemy(value: unknown): value is MatchEnemy {
  return object(value) && isString(value.enemyId) && isString(value.kindId) &&
    nonNegative(value.hp) && positive(value.maxHp) && finite(value.markedUntilMs) &&
    finite(value.slowedUntilMs) && finite(value.slowMultiplier) &&
    optional(value.targetPlayerId, (entry) => nullable(entry, isString)) &&
    optional(value.source, (source) => source === "preplaced" || source === "wandering" || source === "wave") &&
    optional(value.state, (state) => state === "dormant" || state === "active") &&
    optional(value.action, (entry) => nullable(entry, enemyAction)) &&
    optional(value.swing, (swing) => nullable(swing, (data) =>
      object(data) && nullable(data.targetPlayerId, isString) && nullable(data.doorId, isString) &&
      optional(data.skillId, isString) && optional(data.startedAtMs, nonNegative) &&
      nonNegative(data.resolvesAtMs))) && point(value);
}

function door(value: unknown): value is DoorState {
  return object(value) && isString(value.id) && boolean(value.closed) && nonNegative(value.hitsRemaining);
}

function warning(value: unknown): value is WaveWarning {
  return object(value) && positive(value.wave) && side(value.side) && nonNegative(value.spawnsAtMs) &&
    optional(value.sides, (items) => array(items, side));
}

function wave(value: unknown): value is Wave {
  return object(value) && positive(value.number) && side(value.side) &&
    nonNegative(value.startsAtMs) && nonNegative(value.planned) && nonNegative(value.spawned) &&
    optional(value.batches, positive) && optional(value.spawnedBatches, nonNegative) &&
    optional(value.alive, nonNegative) && optional(value.queued, nonNegative) &&
    optional(value.sides, (items) => array(items, side));
}

function teamMember(value: unknown): value is TeamMember {
  return object(value) && isString(value.playerId) && isString(value.classId) &&
    boolean(value.connected) && nonNegative(value.hp) && positive(value.maxHp) && boolean(value.downed);
}

function result(value: unknown): value is MatchResult {
  return object(value) && (value.outcome === "win" || value.outcome === "loss") &&
    (value.reason === "dawn" || value.reason === "team_down" || value.reason === "team_left") &&
    optional(value.teamKills, nonNegative) && optional(value.wavesCleared, nonNegative) &&
    optional(value.searchesCompleted, nonNegative) &&
    optional(value.pressure, (p) => object(p) && nonNegative(p.nearbyEmptyMs) &&
      nonNegative(p.longestNearbyEmptyMs) && nonNegative(p.noActiveEnemiesMs) &&
      optional(p.firstNearbyAtMs, (at) => nullable(at, nonNegative)) && optional(p.uniqueNearbyEnemies, nonNegative)) &&
    optional(value.players, (players) => Array.isArray(players) && players.every((player) =>
      object(player) && isString(player.playerId) && progression(player.progression)));
}

function matchEvent(value: unknown): value is MatchEvent {
  if (!object(value)) return false;
  switch (value.type) {
    case "shot":
      return isString(value.playerId) && isString(value.skillId) &&
        nullable(value.enemyId, isString) && nonNegative(value.damage) && point(value.from) && point(value.to) &&
        optional(value.blocked, boolean) && optional(value.bonusDamage, nonNegative);
    case "emptyAmmo":
      return isString(value.playerId) && isString(value.skillId);
    case "enemyAttack":
      return isString(value.enemyId) && isString(value.skillId) && isString(value.playerId) &&
        nonNegative(value.damage) && optional(value.attackKind, attackKind);
    case "enemySwingMiss":
      return isString(value.enemyId) && isString(value.skillId) && optional(value.attackKind, attackKind);
    case "enemyInterrupted":
      return isString(value.enemyId) && isString(value.skillId) && isString(value.playerId) && nonNegative(value.untilMs);
    case "doorHit":
      return isString(value.enemyId) && isString(value.doorId) && nonNegative(value.hitsRemaining);
    case "supplyUsed":
      return isString(value.playerId) && isString(value.supplyId) && optional(value.amount, nonNegative) &&
        optional(value.usedVoucher, boolean) && optional(value.teamSupplyVouchers, nonNegative);
    case "skillCast":
      return isString(value.playerId) && isString(value.skillId) && point(value);
    case "skillHealed":
      return isString(value.playerId) && isString(value.skillId) && isString(value.targetPlayerId) &&
        positive(value.amount);
    case "supportClaimed":
      return isString(value.playerId) && isString(value.supportId) && supportKind(value.kind) &&
        nonNegative(value.amount) && nonNegative(value.teamSupplyVouchers);
    case "revived":
      return isString(value.playerId) && isString(value.targetPlayerId);
    case "enemyKilled":
      return isString(value.enemyId) && isString(value.kindId) &&
        isString(value.killerPlayerId) && nonNegative(value.xpPerPlayer);
    case "levelUp":
      return isString(value.playerId) && positive(value.level) && nonNegative(value.unspentPoints);
    case "searchStarted":
      return isString(value.playerId) && isString(value.supplyId);
    case "searchCancelled":
      return isString(value.playerId) && isString(value.supplyId) && searchReason(value.reason);
    default:
      return false;
  }
}

function isServerMessage(value: unknown): value is ServerMessage {
  if (!object(value) || !optional(value.requestId, isString)) return false;
  if (value.type === "error") {
    return isString(value.code) && isString(value.message) && optional(value.file, isString) &&
      optional(value.field, isString);
  }
  if (!isRoomCode(value.roomCode)) return false;

  switch (value.type) {
    case "room.left":
      return true;
    case "room.state":
      return isString(value.selfPlayerId) && isString(value.hostPlayerId) &&
        (value.phase === "lobby" || value.phase === "running" || value.phase === "ended") &&
        array(value.players, roomPlayer) && optional(value.resumeToken, isResumeToken) &&
        optional(value.configVersion, isString) && optional(value.levelId, isString) &&
        optional(value.config, roomConfig);
    case "player.allocated":
      return isString(value.playerId) && isString(value.requestId) && upgradeAttribute(value.stat) &&
        progression(value.progression) && nonNegative(value.damage) && positive(value.maxHp) &&
        positive(value.moveSpeed);
    case "player.skillUsed":
      return isString(value.requestId) && isString(value.playerId) && isString(value.skillId) &&
        nonNegative(value.readyAtMs) && optional(value.usesRemaining, (part) => nullable(part, nonNegative)) &&
        optional(value.fieldId, isString) && optional(value.supportId, isString) &&
        optional(value.targetPlayerId, isString) && optional(value.amount, nonNegative);
    case "match.started":
    case "match.state":
    case "match.ended":
      return Number.isSafeInteger(value.tick) && nonNegative(value.elapsedMs) &&
        nonNegative(value.remainingMs) && size(value.world) && array(value.players, matchPlayer) &&
        optional(value.levelId, isString) && optional(value.durationMs, positive) &&
        optional(value.teamKills, nonNegative) && optional(value.searchesCompleted, nonNegative) &&
        optional(value.maxAliveEnemies, positive) && optional(value.reinforcementAlive, nonNegative) &&
        optional(value.activeEnemies, nonNegative) &&
        optional(value.team, (items) => array(items, teamMember)) &&
        optional(value.queuedSpawns, nonNegative) && optional(value.configVersion, isString) && optional(value.map, map) &&
        optional(value.enemies, (items) => array(items, enemy)) && optional(value.door, (status) => nullable(status, door)) &&
        optional(value.supplies, (items) => array(items, supply)) &&
        optional(value.ammoWaypoint, ammoWaypoint) &&
        optional(value.slowFields, (items) => array(items, slowField)) &&
        optional(value.supportObjects, (items) => array(items, supportObject)) &&
        optional(value.teamSupplyVouchers, nonNegative) && optional(value.teamSupplyVoucherCap, nonNegative) &&
        optional(value.startingPlayers, positive) && optional(value.waves, (items) => array(items, wave)) &&
        optional(value.wanderingSpawned, nonNegative) &&
        optional(value.warning, (entry) => nullable(entry, warning)) &&
        optional(value.result, (entry) => nullable(entry, result)) &&
        (value.events === undefined || Array.isArray(value.events));
    default:
      return false;
  }
}

export function readServerMessage(data: unknown): ServerMessage | null {
  if (!isString(data)) return null;
  try {
    const event: unknown = JSON.parse(data);
    if (!isServerMessage(event)) return null;
    if (event.type === "match.started" || event.type === "match.state" || event.type === "match.ended") {
      if (event.events) event.events = event.events.filter(matchEvent);
    }
    return event;
  } catch {
    return null;
  }
}

const errors: Readonly<Record<string, string>> = {
  INVALID_JSON: "服务器无法读取请求。",
  INVALID_MESSAGE: "请求内容不符合服务器要求。",
  UNKNOWN_TYPE: "服务器不支持这项操作。",
  ALREADY_IN_ROOM: "你已经在一个房间里。",
  NOT_IN_ROOM: "你已离开房间，请重新加入。",
  ROOM_NOT_FOUND: "找不到该房间，请核对房号。",
  ROOM_FULL: "房间已满（4 人）。",
  WRONG_PHASE: "房间当前已开局或结束，无法进行此操作。",
  NOT_HOST: "只有房主可以开局。",
  NOT_ENOUGH_PLAYERS: "至少需要 2 人才能开局。",
  CLASSES_REQUIRED: "所有玩家都需要先选好职业。",
  ROOM_LIMIT: "服务器房间已满，请稍后再试。",
  RESUME_EXPIRED: "原会话已过期，请重新建房或加入。",
  SESSION_ACTIVE: "原连接尚未断开，正在重试。",
  CONFIG_INVALID: "策划配置无效，无法创建新房。",
  DUPLICATE_ALLOCATION: "这次属性分配已生效。",
  NO_STAT_POINTS: "暂时没有可分配点数。",
  STAT_MAXED: "这项属性已经达到上限。",
  DUPLICATE_SKILL_REQUEST: "本次技能已经生效。",
  SKILL_NOT_AVAILABLE: "当前职业没有这项技能。",
  SKILL_COOLDOWN: "技能正在冷却。",
  PLAYER_DOWNED: "倒地时无法施放技能。",
  INVALID_SKILL_TARGET: "该位置无法施放技能。",
  SKILL_EXHAUSTED: "本局使用次数已用完。",
  SKILL_DEPLOY_LIMIT: "此前的装置或箱子仍在场。",
  TEAM_VOUCHER_FULL: "队伍补给券已满。",
  NO_HEAL_TARGET: "治疗范围内需要有受伤的站立队友。",
};

export function errorText(error: ServerError): string {
  const { code, file, field, message } = error;
  if (code === "CONFIG_INVALID") {
    const location = [file, field].filter(Boolean).join(" · ");
    return errors.CONFIG_INVALID + (location ? " " + location + " — " : " ") + message;
  }
  return Object.prototype.hasOwnProperty.call(errors, code)
    ? errors[code]
    : "服务器拒绝了操作（" + code + "）：" + message;
}
