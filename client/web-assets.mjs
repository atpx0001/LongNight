import { readFile } from "node:fs/promises";

export async function spineRuntimeSource() {
  const base = new URL("./node_modules/@esotericsoftware/spine-core/", import.meta.url);
  const notice = await readFile(new URL("LICENSE", base), "utf8");
  const code = await readFile(new URL("dist/esm/spine-core.min.mjs", base));
  return Buffer.concat([Buffer.from("/*!\n" + notice.trimEnd() + "\n*/\n"), code]);
}

// Serve only the scenery and visual parameters used by local practice.
// Keep spawn points, drops and the rest of the server config private.
export async function streetPreview() {
  const config = async path => JSON.parse(await readFile(new URL("../shared/config/" + path + ".json", import.meta.url), "utf8"));
  const { id, grid, garage, door, passages, roads, walls, playerRadius, enemyRadius } = await config("maps/garage-district");
  const map = { id, grid, garage, door, passages, roads, walls, playerRadius, enemyRadius,
    entries: [], supplies: [], vision: { halfAngleDeg: 60 } };
  const classes = await Promise.all(["commander", "assault", "sniper", "gunner", "medic", "engineer"].map(async key => {
    const { id, name, description, maxHp, moveSpeed, visionRange, skillIds } = await config("classes/" + key);
    const { params: { cooldownMs, range } } = await config("skills/" + skillIds[0]);
    return { id, name, description, maxHp, moveSpeed, visionRange, cooldownMs, range };
  }));
  const enemies = await Promise.all(["zombie_common", "zombie_runner", "zombie_brute"].map(async key => {
    const { id, name, description, maxHp, moveSpeed, hitRadius } = await config("enemies/" + key);
    return { id, name, description, maxHp, moveSpeed, hitRadius };
  }));
  return Buffer.from(JSON.stringify({ map, classes, enemies }));
}
