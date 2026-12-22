// LongNight UI 样板。数值取自 shared/config，队员与战况为示例数据。
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const stage = $("stage");

/* ── 数据 ── */
const WAVES = [[45, "w", 24], [110, "e", 24], [180, "w", 32], [250, "e", 66], [325, "we", 78], [415, "we", 100]];
const NIGHT = 480;
const XP = [0, 30, 80, 145, 225, 320, 440, 575, 720];
const FACES = { assault: [134, 5, 178], sniper: [529, 0, 182], gunner: [950, 6, 191], medic: [143, 416, 178], engineer: [530, 412, 190], commander: [952, 414, 180] };
const ORDER = Object.keys(FACES);
const ROLES = {
  assault: { name: "突击手", color: "#ffa389", desc: "先标记，再让队友集火。", hp: 110, ammo: 48, sight: 640, skills: [
    [0, "突击步枪", "伤害 30，每 0.4 秒一发"], [1, "标记", "命中后队友下一发多打 18"]] },
  sniper: { name: "狙击手", color: "#93baff", desc: "站得远，专打抬手的感染者。", hp: 90, ammo: 24, sight: 870, skills: [
    [2, "狙击步枪", "伤害 62，每 1 秒一发"], [3, "打断", "命中蓄势的敌人，取消攻击"]] },
  gunner: { name: "火力手", color: "#efb673", desc: "用连射拖慢敌人，守住近处。", hp: 125, ammo: 66, sight: 520, skills: [
    [4, "轻机枪", "伤害 18，每 0.25 秒一发"], [5, "压制", "命中减速 40%，持续 1.2 秒"]] },
  medic: { name: "医疗兵", color: "#83f1b0", desc: "看住退路，救治受伤的队友。", hp: 105, ammo: 48, sight: 580, skills: [
    [6, "医疗卡宾枪", "伤害 26，每 0.45 秒一发"], [7, "现场治疗", "恢复 32 生命，冷却 30 秒", "Q"]] },
  engineer: { name: "工程兵", color: "#ff9c3f", desc: "在路口放减速装置，争取时间。", hp: 115, ammo: 54, sight: 480, skills: [
    [8, "工程冲锋枪", "伤害 25，每 0.35 秒一发"], [9, "减速装置", "减速 35%，持续 10 秒", "Q"]] },
  commander: { name: "指挥官", color: "#53f1de", desc: "呼叫弹药和物资，安排补给。", hp: 100, ammo: 42, sight: 730, skills: [
    [10, "勤务步枪", "伤害 28，每 0.55 秒一发"], [11, "呼叫弹药箱", "投放 18 发，每局 4 次", "Q"], [12, "呼叫物资箱", "投放补给券，每局 3 次", "R"]] },
};
const TEAM = [["夜巡", "commander"], ["青禾", "medic"], ["阿焊", "engineer"], ["星火", "gunner"]];

/* ── 小图形 ── */
const px = (rows, cls = "") => {
  const w = rows[0].length;
  let d = "";
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === "#") d += `M${x} ${y}h1v1h-1z`; }));
  return `<svg class="${cls}" viewBox="0 0 ${w} ${rows.length}" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
};
const MOON = ["..###...", ".###....", "###.....", "###.....", "###....#", "####..##", ".######.", "..####.."];
const SUN = ["#....##....#", ".#........#.", "....####....", "..########..", ".##########.", "############"];
const CHEV = ["##...", ".##..", "..##.", "...##", "...##", "..##.", ".##..", "##..."];

const setFace = (node, id) => {
  const [x, y, s] = FACES[id];
  node.style.setProperty("--fs", 1254 / s * 100 + "%");
  node.style.setProperty("--fx", x / (1254 - s) * 100 + "%");
  node.style.setProperty("--fy", y / (1254 - s) * 100 + "%");
};
const faceHtml = (id) => `<span class="face" data-face="${id}"></span>`;
const paintFaces = (scope = document) => scope.querySelectorAll("[data-face]").forEach((n) => setFace(n, n.dataset.face));
const figHtml = (id) => {
  const n = ORDER.indexOf(id);
  return `<i class="fig" style="--fx:${n % 3 * 50}%;--fy:${n < 3 ? 0 : 49.5}%"></i>`;
};
const icon = (sheet, n, c, cls = "") => `<i class="ic ${cls}" style="--sheet:var(--${sheet});--n:${n};--c:${c}"></i>`;
const mmss = (s) => { s = Math.max(0, Math.ceil(s)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };

// 像素圆盘：一格 = 2 个界面单位。ring 为进度环，shade 为冷却遮罩。
function disc(canvas, d, { fill, top = fill, rim, ring = 1, off = "#2a3b50", shade = 0, alpha = 1 }) {
  const n = Math.round(d / 2);
  canvas.width = canvas.height = n;
  const g = canvas.getContext("2d");
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x + .5 - n / 2, dy = y + .5 - n / 2, r = Math.hypot(dx, dy);
    if (r > n / 2) continue;
    const turn = (Math.atan2(dx, -dy) / Math.PI / 2 + 1) % 1;
    const depth = n / 2 - r;
    g.globalAlpha = depth < 3 ? 1 : alpha;
    g.fillStyle = depth < 1 ? "#050a14" : depth < 3 ? (turn < ring ? rim : off) : turn < shade ? "#070d18" : dy < -n * .12 ? top : fill;
    g.fillRect(x, y, 1, 1);
  }
}

function night(node, t, { live = true, caption = "" } = {}) {
  const p = (s) => s / NIGHT * 100 + "%";
  const next = WAVES.findIndex(([at]) => at > t);
  node.style.setProperty("--t", p(Math.min(t, NIGHT)));
  node.innerHTML = '<span class="rest"></span>' + WAVES.map(([at], i) => {
    const state = at > t ? (i === next && live ? "next" : "") : live && at + 40 > t ? "now" : "done";
    return `<span class="tick ${state}" style="left:${p(at)}"></span>`;
  }).join("") + (t < NIGHT ? px(MOON, "moon") : "") + px(SUN, "sun") + caption;
}

/* ── 组队 ── */
let myRole = "commander";
function squad() {
  const team = TEAM.map(([name, role], i) => [name, i ? role : myRole]);
  team[0][0] = $("nick").value || "夜巡";
  $("lineup").innerHTML = team.map(([name, role], i) => `<li class="${i ? "" : "me"}" style="--rc:${ROLES[role].color}">${figHtml(role)}
    <div class="plate"><b>${name}</b><span>${ROLES[role].name}${i ? "" : " · 房主"}</span></div></li>`).join("");
  $("roles").innerHTML = ORDER.map((id) => `<button role="radio" aria-checked="${id === myRole}" data-role="${id}" style="--rc:${ROLES[id].color}">${faceHtml(id)}${ROLES[id].name}</button>`).join("");
  paintFaces($("roles"));
  const r = ROLES[myRole];
  document.querySelector(".dossier").style.setProperty("--rc", r.color);
  $("d-icon").style.cssText = `--sheet:var(--rolemarks);--n:6;--c:${ORDER.indexOf(myRole)}`;
  $("d-name").textContent = r.name;
  $("d-desc").textContent = r.desc;
  $("d-stats").innerHTML = [["生命", r.hp, 125], ["弹药", r.ammo, 66], ["视距", r.sight, 870]].map(([k, v, max]) =>
    `<dt>${k}</dt><dd class="seg" style="--v:${Math.round(v / max * 10) * 10}%"></dd><dd class="num">${v}</dd>`).join("");
  $("d-skills").innerHTML = r.skills.map(([c, name, text, key]) =>
    `<li>${icon("skills", 18, c)}<div>${name}${key ? `<kbd>${key}</kbd>` : ""}<p>${text}</p></div></li>`).join("");
}
$("roles").addEventListener("click", (e) => {
  const b = e.target.closest("[data-role]");
  if (b) { myRole = b.dataset.role; squad(); }
});

/* ── 战斗 ── */
const base = { t: 262, hp: 76, ammo: 57, xp: 262, points: 0, stats: [2, 1, 1], q: 0, r: 41, qn: 3, rn: 2, tickets: 1, kills: 24,
  mates: [["青禾", "medic", 92, 105], ["阿焊", "engineer", 61, 115], ["星火", "gunner", 118, 125]], act: null, progress: 0, held: false, later: false };
const PRESETS = {
  fight: {},
  warn: { t: 172, kills: 16, xp: 180, hp: 92, stats: [1, 1, 1] },
  level: { t: 214, kills: 21, xp: 228, points: 1, hp: 88, stats: [1, 1, 1] },
  search: { t: 224, kills: 22, xp: 240, ammo: 19, act: "search", progress: .4, held: true },
  danger: { t: 433, kills: 176, xp: 720, hp: 21, ammo: 6, q: 22, r: 0, qn: 1, stats: [3, 3, 2], act: "rescue",
    mates: [["青禾", "medic", 34, 105], ["阿焊", "engineer", 97, 115], ["星火", "gunner", 0, 125]] },
};
const KEYS = {
  fire: { d: 88, x: 64, y: 60 }, act: { d: 60, x: 147, y: 44 }, q: { d: 54, x: 125, y: 118 }, r: { d: 54, x: 58, y: 143 }, look: { d: 46, x: 190, y: 100 },
};
let s = structuredClone(base);
let firing = false, toastTimer = 0;

$("pad").innerHTML = Object.entries(KEYS).map(([id, k]) => {
  const inner = {
    fire: icon("hud", 5, 3) + "<b></b>", act: "<span></span>", look: icon("actions", 8, 0),
    q: icon("support", 8, 2) + '<b class="cd"></b><span class="uses"></span>', r: icon("support", 8, 3) + '<b class="cd"></b><span class="uses"></span>',
  }[id];
  const hint = { fire: "空格", act: "E", q: "Q", r: "R", look: "右键" }[id];
  const label = { fire: "按住射击，拖动瞄准", act: "交互", q: "呼叫弹药箱", r: "呼叫物资箱", look: "按住观察" }[id];
  return `<button class="key ${id}" data-key="${id}" aria-label="${label}" title="${label}" style="--d:${k.d / 10}rem;--x:${k.x / 10}rem;--y:${k.y / 10}rem"><canvas></canvas>${inner}<kbd>${hint}</kbd></button>`;
}).join("");
const key = Object.fromEntries(Object.keys(KEYS).map((id) => [id, document.querySelector(`[data-key=${id}]`)]));
const paintKey = (id, look) => disc(key[id].firstElementChild, KEYS[id].d, look);
disc($("stick").children[0], 108, { fill: "#0c1728", rim: "#6f8ca3", alpha: .5 });
disc($("stick").children[1], 46, { fill: "#35807c", top: "#5db3a8", rim: "#b8f5e4" });
paintKey("look", { fill: "#13243a", top: "#1e3650", rim: "#6f8ca3", alpha: .86 });
document.querySelectorAll(".alarm").forEach((n) => { n.innerHTML = px(CHEV, "chev") + "<p></p>"; });

const maxHp = () => 100 + 16 * s.stats[1];
const toast = (text) => { $("toast").textContent = text; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("toast").textContent = ""; }, 2200); };

function battle() {
  const el = document.querySelector(".battle");
  const next = WAVES.findIndex(([at]) => at > s.t);
  const now = WAVES.findLastIndex(([at]) => at <= s.t);
  const wait = next < 0 ? Infinity : WAVES[next][0] - s.t;
  const warning = wait <= 10;
  const active = now >= 0 && s.t - WAVES[now][0] < 40;
  const gate = { w: "西街口", e: "东街口", we: "东西两侧" };

  $("clock").textContent = mmss(NIGHT - s.t);
  night($("night"), s.t);
  $("wave").className = warning || active ? "hot" : "";
  $("wave").innerHTML = active && !warning ? `<b>第 ${now + 1} 波来袭</b> · ${gate[WAVES[now][1]]}`
    : next < 0 ? "<b>最后一波已过</b>" : `<b>第 ${next + 1} 波</b> · ${gate[WAVES[next][1]]} · ${mmss(wait)}`;
  for (const [side, id] of [["w", "west"], ["e", "east"]]) {
    const on = warning && WAVES[next][1].includes(side);
    el.classList.toggle("warn-" + id, on);
    if (on) $("alarm-" + id).lastElementChild.innerHTML = `<b>${gate[side]}</b>第 ${next + 1} 波 · ${Math.ceil(wait)} 秒`;
  }

  $("mates").innerHTML = s.mates.map(([name, role, hp, max]) => `<li class="${hp ? hp / max < .35 ? "low" : "" : "down"}" style="--rc:${ROLES[role].color};--v:${hp / max * 100}%">
    ${faceHtml(role)}<b>${name}${hp ? "" : " 倒地"}</b><span class="bar"></span></li>`).join("");
  paintFaces($("mates"));

  const level = XP.findLastIndex((x) => x <= s.xp) + 1;
  const from = XP[level - 1], to = XP[level];
  $("hp").textContent = s.hp;
  $("hpmax").textContent = "/" + maxHp();
  $("lv").textContent = s.points && s.later ? "可加 " + s.points + " 点" : level + " 级";
  $("lv").classList.toggle("plus", s.points > 0 && s.later);
  document.querySelector(".hpbar").style.setProperty("--v", s.hp / maxHp() * 100 + "%");
  document.querySelector(".xpbar").style.setProperty("--v", (to ? (s.xp - from) / (to - from) * 100 : 100) + "%");
  el.classList.toggle("critical", s.hp / maxHp() <= .3);
  el.classList.toggle("leveling", s.points > 0 && !s.later);
  $("tickets").textContent = s.tickets + "/2";
  $("kills").textContent = s.kills;
  if (s.points) {
    $("perks").innerHTML = `<p>升到 ${level} 级，选一项强化<button class="later">稍后</button></p>` + [["火力", "伤害 +12%"], ["体魄", "生命 +16"], ["机动", "移速 +7%"]].map(([name, gain], i) =>
      `<button data-perk="${i}" ${s.stats[i] > 2 ? "disabled" : ""}>${icon("waves", 6, 3 + i)}<span>${name}</span><small>${gain}</small><span class="pips">${[0, 1, 2].map((n) => `<i class="${n < s.stats[i] ? "on" : ""}"></i>`).join("")}</span></button>`).join("");
  }
  pad();
}

function pad() {
  const el = document.querySelector(".battle");
  const dry = s.ammo <= 10;
  key.fire.querySelector("b").textContent = s.ammo;
  key.fire.classList.toggle("dry", dry);
  paintKey("fire", { fill: firing ? "#c8672e" : "#7a3c22", top: firing ? "#e2843c" : "#a4552b", rim: dry ? "#ff6b57" : "#ffcb72", alpha: .92 });
  for (const [id, total, left, uses] of [["q", 65, s.q, s.qn], ["r", 105, s.r, s.rn]]) {
    const ready = left <= 0 && uses > 0;
    paintKey(id, { fill: "#12303a", top: "#1b4a50", rim: ready ? "#6fe8cb" : "#6f8ca3", ring: ready ? 1 : 1 - left / total, shade: left / total, alpha: .9 });
    key[id].classList.toggle("cooling", !ready);
    key[id].querySelector(".cd").textContent = left > 0 ? Math.ceil(left) : "";
    key[id].querySelector(".uses").innerHTML = Array.from({ length: id === "q" ? 4 : 3 }, (_, i) => `<i class="${i < uses ? "on" : ""}"></i>`).join("");
  }
  const act = s.act;
  const amber = act === "search", busy = s.progress > 0;
  key.act.querySelector("span").innerHTML = act === "search" ? icon("waves", 6, busy ? 1 : 0) : act === "rescue" ? icon("actions", 8, 1) : icon("hud", 5, 4);
  key.act.setAttribute("aria-label", { search: "搜索弹药", rescue: "按住救援" }[act] || "交互");
  paintKey("act", act ? { fill: amber ? "#5a3a1c" : "#14443f", top: amber ? "#7c5226" : "#1d6158", rim: amber ? "#ffb44b" : "#6fe8cb", ring: busy ? s.progress : 1, alpha: .94 }
    : { fill: "#13243a", top: "#1e3650", rim: "#6f8ca3", alpha: .86 });
  el.classList.toggle("has-prompt", Boolean(act));
  $("prompt").innerHTML = act === "search" ? (busy ? `<b>正在搜索弹药</b>再按取消` : "<b>搜索弹药 +112</b>点一下，3 秒")
    : act === "rescue" ? (busy ? `<b>正在救援 星火</b>别松手` : "<b>救援 星火</b>按住 3 秒") : "";
}

function use(id) {
  if (s[id] > 0 || s[id + "n"] < 1) return;
  s[id] = id === "q" ? 65 : 105;
  s[id + "n"]--;
  toast(id === "q" ? "弹药箱已呼叫" : "物资箱已呼叫");
  pad();
}
function interact(down) {
  if (s.act === "search" && down) { s.held = !s.held; if (!s.held) s.progress = 0; }
  if (s.act === "rescue") { s.held = down; if (!down) s.progress = 0; }
  pad();
}
function shoot(on) { firing = on; pad(); }
$("pad").addEventListener("pointerdown", (e) => {
  const id = e.target.closest("[data-key]")?.dataset.key;
  if (id === "fire") shoot(true);
  if (id === "act") interact(true);
  if (id === "q" || id === "r") use(id);
});
window.addEventListener("pointerup", () => { if (firing) shoot(false); if (s.act === "rescue" && s.held) interact(false); });
$("lv").onclick = () => { s.later = false; battle(); };
$("perks").addEventListener("click", (e) => {
  if (e.target.closest(".later")) { s.later = true; battle(); return; }
  const b = e.target.closest("[data-perk]");
  if (!b || b.disabled) return;
  const i = +b.dataset.perk;
  s.stats[i]++; s.points--;
  if (i === 1) s.hp += 16;
  toast(["火力", "体魄", "机动"][i] + "提升到 " + s.stats[i]);
  battle();
});
const stick = $("stick");
stick.addEventListener("pointerdown", (e) => {
  stick.setPointerCapture(e.pointerId);
  const box = stick.getBoundingClientRect();
  const move = (ev) => {
    let x = ev.clientX - box.x - box.width / 2, y = ev.clientY - box.y - box.height / 2;
    const k = Math.min(1, box.width * .3 / (Math.hypot(x, y) || 1));
    stick.children[1].style.transform = `translate(${x * k}px, ${y * k}px)`;
  };
  move(e);
  stick.onpointermove = move;
  stick.onpointerup = stick.onpointercancel = () => { stick.onpointermove = null; stick.children[1].style.transform = ""; };
});

let last = performance.now(), shotAt = 0;
setInterval(() => {
  const now = performance.now(), dt = Math.min(.5, (now - last) / 1000);
  last = now;
  if (view.screen !== "battle" || view.frozen) return;
  s.t = Math.min(NIGHT, s.t + dt);
  s.q = Math.max(0, s.q - dt); s.r = Math.max(0, s.r - dt);
  if (firing && s.ammo > 0 && now - shotAt > 550) { s.ammo--; shotAt = now; }
  if (s.held) {
    s.progress += dt / 3;
    if (s.progress >= 1) {
      if (s.act === "search") { s.ammo += 112; toast("搜到弹药 +112"); }
      else { s.mates[2][2] = 40; toast("你救起了星火"); }
      s.act = null; s.held = false; s.progress = 0;
    }
  }
  if (document.activeElement?.dataset.perk === undefined && !$("perks").matches(":hover")) battle(); else pad();
}, 100);

/* ── 结算 ── */
function result() {
  const win = view.result === "win";
  const t = win ? NIGHT : 303;
  const rows = win ? [["夜巡", "commander", 38], ["青禾", "medic", 44], ["阿焊", "engineer", 67], ["星火", "gunner", 92]]
    : [["夜巡", "commander", 21], ["青禾", "medic", 17], ["阿焊", "engineer", 29], ["星火", "gunner", 36]];
  const best = Math.max(...rows.map((r) => r[2]));
  document.querySelector(".result").className = "screen result " + view.result;
  $("r-title").textContent = win ? "天亮了" : "没能撑到天亮";
  $("r-why").textContent = win ? "队伍守到了最后。" : "全员倒地，离天亮还有 " + mmss(NIGHT - t) + "。";
  night($("r-night"), t, { live: false, caption: `<span class="cap ${win ? "end" : ""}">${win ? "守满 8 分钟" : "倒在第 4 波之后 · " + mmss(t)}</span>` });
  $("r-team").innerHTML = rows.map(([name, role, kills], i) => `<li class="${i ? "" : "me"} ${kills === best ? "best" : ""}" style="--rc:${ROLES[role].color}">${figHtml(role)}
    <div class="plate"><b>${name}</b><span>${ROLES[role].name}</span><strong>${kills}</strong><small>击杀 · 9 级</small></div></li>`).join("");
  $("r-total").innerHTML = [["队伍击杀", win ? 241 : 103], ["清理波次", win ? "6/6" : "4/6"], ["完成搜索", win ? 16 : 9]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
}

/* ── 评审条与缩放 ── */
const view = { screen: "lobby", battle: "fight", result: "win", size: "fit", frozen: false };
const params = new URLSearchParams(location.search);
for (const k of ["screen", "battle", "result", "size"]) if (params.get(k)) view[k] = params.get(k);
view.frozen = params.has("still");
document.body.classList.toggle("bare", params.has("bare"));
let old = false;

function show() {
  document.querySelectorAll(".screen").forEach((n) => { n.hidden = n.dataset.screen !== view.screen; });
  document.querySelectorAll("#review [data-group]").forEach((g) => {
    const name = g.dataset.group;
    g.hidden = (name === "battle" || name === "result") && name !== view.screen;
    g.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === view[name]));
  });
  if (view.screen === "squad") squad();
  if (view.screen === "battle") { s = structuredClone({ ...base, ...PRESETS[view.battle] }); $("toast").textContent = ""; battle(); }
  if (view.screen === "result") result();
  const video = $("world");
  if (view.screen === "battle" && !view.frozen) video.play().catch(() => {}); else video.pause();
  const shot = { lobby: "lobby", squad: "squad", result: "settlement", battle: { warn: "warning", level: "growth" }[view.battle] || "battle" }[view.screen];
  $("old").src = `../ui-taste/baseline/${view.size === "phone" ? 844 : 1624}/${shot}.png`;
  $("old").hidden = !old;
  $("compare").setAttribute("aria-pressed", old);
  $("compare").textContent = old ? "回到新样板" : "对比现在的界面";
  fit();
}
function fit() {
  const box = $("room").getBoundingClientRect();
  const w = view.size === "phone" ? 844 : Math.floor(Math.min(box.width, box.height * 1624 / 750));
  const step = devicePixelRatio >= 2 ? .5 : 1;
  const unit = view.size === "phone" ? 1 : Math.max(1, Math.min(w / 800, Math.round(w / 844 * .8 / step) * step));
  root.style.fontSize = unit * 10 + "px";
  stage.style.width = w + "px";
  stage.style.height = Math.round(w * 750 / 1624) + "px";
  stage.classList.toggle("phone", view.size === "phone");
  stage.classList.toggle("roomy", w * 750 / 1624 / unit > 430);
}
document.addEventListener("click", (e) => {
  const go = e.target.closest("[data-go]");
  if (go) { view.screen = go.dataset.go; old = false; show(); }
  const b = e.target.closest("#review [data-v]");
  if (b) { view[b.parentNode.dataset.group] = b.dataset.v; show(); }
});
$("compare").onclick = () => { old = !old; show(); };
$("copy").onclick = () => { navigator.clipboard?.writeText("914225"); $("copy").textContent = "已复制"; setTimeout(() => { $("copy").textContent = "复制房号"; }, 1500); };
const code = $("code");
const codeView = () => {
  code.value = code.value.replace(/\D/g, "");
  document.querySelectorAll(".code span").forEach((n, i) => { n.textContent = code.value[i] || ""; n.className = (code.value[i] ? "on " : "") + (i === Math.min(5, code.value.length) ? "at" : ""); });
  $("join-go").disabled = code.value.length < 6;
};
code.oninput = codeView;
codeView();
$("join").onsubmit = (e) => { e.preventDefault(); view.screen = "squad"; show(); };
window.addEventListener("keydown", (e) => {
  if (e.target.matches("input") || e.repeat || view.screen !== "battle") return;
  if (e.code === "KeyQ") use("q");
  if (e.code === "KeyR" && !e.metaKey && !e.ctrlKey) use("r");
  if (e.code === "KeyE") interact(true);
  if (e.code === "Space") { e.preventDefault(); shoot(true); }
});
window.addEventListener("keyup", (e) => {
  if (e.code === "Space" && firing) shoot(false);
  if (e.code === "KeyE" && s.act === "rescue") interact(false);
});
new ResizeObserver(fit).observe($("room"));
paintFaces();
show();
