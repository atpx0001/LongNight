import { classColor, type CatalogClass, type CatalogSkill, type RoomState } from "./protocol.js";
import type { SkillArt } from "./support-art.js";
import { setIcon } from "./pixel-ui.js";
import { element, portraitOrder, setPortrait, text } from "./view.js";

const seats = 4;
const activeKeys = ["Q", "R"];

/** Name, ten-step bar and value for each number. */
export function statRows(list: HTMLElement, rows: readonly (readonly [name: string, value: number, max: number])[]): void {
  list.replaceChildren(...rows.map(([name, value, max]) => {
    const row = document.createElement("div");
    const term = document.createElement("dt");
    const number = document.createElement("dd");
    const bar = document.createElement("i");
    term.textContent = name;
    number.textContent = String(value);
    bar.setAttribute("aria-hidden", "true");
    bar.style.setProperty("--part", Math.max(1, Math.round(value / Math.max(1, max) * 10)) * 10 + "%");
    row.append(term, bar, number);
    return row;
  }));
}

/** The people in the room, standing side by side. */
export function showLineup(room: RoomState | null, roleName: (classId: string) => string): void {
  const people = room?.players ?? [];
  element("room-members").replaceChildren(...Array.from({ length: Math.max(seats, people.length) }, (_, seat) => {
    const player = people[seat];
    const row = document.createElement("li");
    const figure = document.createElement("span");
    const plate = document.createElement("div");
    const name = document.createElement("b");
    const role = document.createElement("span");
    figure.className = "portrait";
    figure.setAttribute("aria-hidden", "true");
    plate.className = "plate";
    // An empty seat or an undecided player keeps a silhouette in line.
    setPortrait(figure, player?.classId ?? portraitOrder[(seat * 5 + 1) % 6], true);
    row.classList.toggle("vacant", !player);
    row.classList.toggle("undecided", Boolean(player && !player.classId));
    row.classList.toggle("away", player?.connected === false);
    row.classList.toggle("me", Boolean(player && player.playerId === room?.selfPlayerId));
    if (player?.classId) row.style.setProperty("--role", classColor(player.classId));
    name.textContent = player?.name ?? "空位";
    role.textContent = !player ? "等人加入" : [
      player.classId ? roleName(player.classId) : "待选职业",
      player.playerId === room?.hostPlayerId ? "房主" : "",
      player.connected === false ? "离线" : "",
    ].filter(Boolean).join(" · ");
    plate.append(name, role);
    row.append(figure, plate);
    return row;
  }));
}

function brief({ effectType, params, description }: CatalogSkill): string {
  const number = (key: string) => typeof params[key] === "number" ? params[key] as number : 0;
  const seconds = (key: string) => number(key) / 1000 + " 秒";
  const slowdown = Math.round((1 - number("speedMultiplier")) * 100) + "%";
  const uses = params.usesPerMatch ? "，每局 " + number("usesPerMatch") + " 次" : "";
  switch (effectType) {
    case "hitscanShot": return "伤害 " + number("damage") + "，每 " + seconds("cooldownMs") + "一发";
    case "markOnHit": return "命中后队友下一发多打 " + number("bonusDamage");
    case "interruptOnHit": return "命中蓄势的敌人，取消攻击";
    case "slowOnHit":
    case "deploySlowDevice": return (effectType === "slowOnHit" ? "命中减速 " : "减速 ") + slowdown + "，持续 " + seconds("durationMs");
    case "fieldHeal": return "恢复 " + number("healAmount") + " 生命，冷却 " + seconds("cooldownMs");
    case "deployAmmoCrate": return "投放 " + number("ammoAmount") + " 发弹药" + uses;
    case "deploySupplyCrate": return "投放补给券" + uses;
    default: return description;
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

/** Everything about the chosen class, straight from the room's config. */
export function showDossier(room: RoomState | null, classId: string | null | undefined, art?: SkillArt): void {
  const info = element("class-info");
  const config = room?.config;
  const selected = config?.classes.find(({ id }) => id === classId);
  element("dossier").style.setProperty("--role", classColor(selected?.id ?? null));
  // The room is redrawn whenever anyone changes. Leave an opened skill alone.
  const key = [config?.version, selected?.id, Boolean(art)].join();
  if (info.dataset.shown === key) return;
  info.dataset.shown = key;
  info.replaceChildren();

  const title = document.createElement("h2");
  const description = document.createElement("p");
  if (!config || !selected) {
    title.textContent = "选一个职业";
    description.textContent = "每人一个职业，选好后这里会显示它的数值和技能。";
    info.append(title, description);
    return;
  }
  const mark = document.createElement("i");
  const column = portraitOrder.indexOf(selected.id);
  if (column >= 0 && column < 6) {
    setIcon(mark, ["roles", column]);
    title.append(mark);
  }
  title.append(selected.name);
  description.textContent = selected.description;
  const stats = document.createElement("dl");
  const most = (value: (item: CatalogClass) => number) => Math.max(...config.classes.map(value));
  const rows: [string, number, number][] = [
    ["生命", selected.maxHp, most((item) => item.maxHp)],
    ["弹药", selected.startingAmmo, most((item) => item.startingAmmo)],
  ];
  if (selected.visionRange !== undefined) rows.push(["视距", selected.visionRange, most((item) => item.visionRange ?? 0)]);
  // Movement is only worth a row when the classes differ.
  if (config.classes.some((item) => item.moveSpeed !== selected.moveSpeed)) {
    rows.push(["移速", selected.moveSpeed, most((item) => item.moveSpeed)]);
  }
  stats.className = "stats";
  statRows(stats, rows);
  info.append(title, description, stats);

  let slot = 0;
  for (const id of selected.skillIds) {
    const skill = config.skills.find((entry) => entry.id === id);
    if (!skill) continue;
    const row = document.createElement("details");
    const summary = document.createElement("summary");
    const icon = document.createElement("i");
    const name = document.createElement("b");
    const short = document.createElement("span");
    const more = document.createElement("p");
    const values = document.createElement("small");
    row.className = "skill";
    row.name = "skill";
    name.textContent = skill.name;
    short.textContent = brief(skill);
    more.textContent = skill.description;
    values.textContent = skillParams(skill);
    const column = art?.icons[id];
    if (typeof column === "number") setIcon(icon, ["skills", column]);
    if (skill.kind === "active" && skill.effectType !== "hitscanShot" && activeKeys[slot]) {
      const key = document.createElement("kbd");
      key.textContent = activeKeys[slot++];
      name.append(key);
    }
    more.append(values);
    summary.append(icon, name, short);
    row.append(summary, more);
    row.addEventListener("toggle", () => {
      if (row.open) row.scrollIntoView({ block: "nearest" });
    });
    info.append(row);
  }
}

export function setupCopyCode(): void {
  const button = element<HTMLButtonElement>("copy-code");
  let timer = 0;
  button.addEventListener("click", async () => {
    const code = element("room-number").textContent ?? "";
    const done = await copy(code);
    text(button, done ? "已复制" : "复制失败");
    window.clearTimeout(timer);
    timer = window.setTimeout(() => text(button, "复制房号"), 1500);
  });
}

// The clipboard API is missing on plain http, which is how LAN games are opened.
async function copy(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.value = value;
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    try {
      return document.execCommand("copy");
    } finally {
      field.remove();
    }
  }
}
