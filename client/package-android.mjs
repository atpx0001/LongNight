// Build the Android playtest package from the same public assets as the Web client.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spineRuntimeSource, streetPreview } from "./web-assets.mjs";

const client = dirname(fileURLToPath(import.meta.url));
const root = dirname(client);

export async function stageAndroid(web) {
  const output = path => {
    const target = join(web, path);
    mkdirSync(dirname(target), { recursive: true });
    return target;
  };
  const copy = path => copyFileSync(join(root, path), output(path.replace(/^client\//, "")));
  const group = (dir, pattern) => {
    for (const name of readdirSync(join(root, dir))) if (pattern.test(name)) copy(dir + "/" + name);
  };

  const html = readFileSync(join(client, "index.html"), "utf8");
  const marker = '<meta name="longnight-ws-port" content="">';
  if (!html.includes(marker)) throw Error("Missing WebSocket port in index.html");
  writeFileSync(output("index.html"), html.replace(marker, marker.replace('content=""', 'content="18769"')));
  writeFileSync(output("street-preview.json"), await streetPreview());
  writeFileSync(output("vendor/spine-core.mjs"), await spineRuntimeSource());
  for (const path of [
    "client/styles.css", "art/v3/menu/garage-night.png", "art/v3/menu/longnight.svg",
    "art/v3/art-index.json", "art/v3/support-classes-art.json",
    "art/v4/actors.json", "art/v4/portraits/crew.png",
  ]) copy(path);
  group("client/dist", /^(?!actor-rig\.js$)[a-z-]+\.js$/);
  for (const dir of ["shared/bots", "shared/bots/roles"]) group(dir, /^[a-z-]+\.mjs$/);
  for (const dir of ["art/v3/fx", "art/v3/scene", "art/v3/ui", "art/v4/environment", "art/v4/environment/ember"]) {
    group(dir, /^[a-z_-]+\.png$/);
  }
  for (const dir of ["art/v4/lighting-lab/actors", "art/v4/environment/lighting-lab"]) {
    group(dir, /^[a-z_-]+-(?:normal|material|albedo)\.png$/);
  }
  group("art/v4/ui", /^(?:[a-z0-9-]+\.(?:png|woff2)|fusion-pixel-OFL\.txt)$/);
  // Include the static fallback but leave the old motion sheets and editable projects out.
  const { actors } = JSON.parse(readFileSync(join(root, "art/v4/actors.json"), "utf8"));
  for (const id of Object.keys(actors)) {
    copy("art/v4/sprites/" + id + ".png");
    for (const ext of ["atlas", "json", "png"]) copy("art/v4/spine/" + id + "." + ext);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const web = mkdtempSync(join(tmpdir(), "longnight-web-"));
  try {
    await stageAndroid(web);
    const apk = resolve(process.argv[2] || join(client, "evidence/android/LongNight-playtest.apk"));
    mkdirSync(dirname(apk), {recursive: true});
    execFileSync("bash", [join(client, "android/build.sh"), web, apk], { stdio: "inherit" });
  } finally {
    rmSync(web, { recursive: true, force: true });
  }
}
