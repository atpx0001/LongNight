import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { spineRuntimeSource, streetPreview } from "./web-assets.mjs";

const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 8080);
const wsPort = process.env.LONGNIGHT_WS_PORT;
if (wsPort && (!/^\d{1,5}$/.test(wsPort) || Number(wsPort) < 1 || Number(wsPort) > 65535)) {
  throw new Error("LONGNIGHT_WS_PORT must be a valid port number");
}
const zip = promisify(gzip);
const surfaceAsset = /^\/art\/v4\/(?:lighting-lab\/actors|environment\/lighting-lab)\/[a-z_-]+-(?:normal|material|albedo)\.png$/;
const spineAsset = /^\/art\/v4\/spine\/(?:assault|sniper|gunner|medic|engineer|commander|zombie_(?:common|runner|brute))\.(json|atlas|png)$/;
const uiAsset = /^\/art\/v4\/ui\/[a-z0-9-]+\.(png|woff2)$/;
const spineTypes = { json: "application/json; charset=utf-8", atlas: "text/plain; charset=utf-8", png: "image/png" };
const spineRuntime = "/vendor/spine-core.mjs";

function acceptsGzip(header = "") {
  let wildcard = 0;
  for (const part of header.split(",")) {
    const [coding, ...parameters] = part.trim().toLowerCase().split(";");
    const weight = parameters.find(parameter => parameter.trim().startsWith("q="));
    const q = weight === undefined ? 1 : Number(weight.trim().slice(2));
    if (coding.trim() === "gzip") return q > 0;
    if (coding.trim() === "*") wildcard = q;
  }
  return wildcard > 0;
}

const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  [spineRuntime, ["spine-core.mjs", "text/javascript; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/street-preview.json", ["street-preview.json", "application/json; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/art/v4/portraits/crew.png", ["../art/v4/portraits/crew.png", "image/png"]],
  ["/art/v4/actors.json", ["../art/v4/actors.json", "application/json; charset=utf-8"]],
  ["/art/v3/menu/garage-night.png", ["../art/v3/menu/garage-night.png", "image/png"]],
  ["/art/v3/menu/longnight.svg", ["../art/v3/menu/longnight.svg", "image/svg+xml"]],
  ["/art/v3/art-index.json", ["../art/v3/art-index.json", "application/json; charset=utf-8"]],
  ["/art/v3/support-classes-art.json", ["../art/v3/support-classes-art.json", "application/json; charset=utf-8"]],
  ["/art/v2/support-classes-art.json", ["../art/v2/support-classes-art.json", "application/json; charset=utf-8"]],
]);

createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }

  const pathname = (request.url || "").split("?")[0];
  const spine = spineAsset.exec(pathname);
  const compressible = pathname === spineRuntime || Boolean(spine && spine[1] !== "png");
  const ui = uiAsset.exec(pathname);
  const asset = files.get(pathname) ??
    (ui ? [".." + pathname, ui[1] === "png" ? "image/png" : "font/woff2"] : null) ??
    (surfaceAsset.test(pathname) ? [".." + pathname, "image/png"] : null) ??
    (spine ? [".." + pathname, spineTypes[spine[1]]] : null) ??
    (/^\/dist\/[a-z-]+\.js$/.test(pathname) ? [pathname.slice(1), "text/javascript; charset=utf-8"] : null) ??
    (/^\/shared\/bots\/(?:roles\/)?[a-z-]+\.mjs$/.test(pathname) ? [".." + pathname, "text/javascript; charset=utf-8"] : null) ??
    (/^\/art\/v4\/(?:sprites(?:\/anim)?|environment(?:\/ember)?)\/[a-z_-]+\.png$/.test(pathname) ? [".." + pathname, "image/png"] : null) ??
    (/^\/art\/v[23]\/(?:sprites(?:\/anim)?|scene|fx|ui)\/[a-z_-]+\.png$/.test(pathname) ? [".." + pathname, "image/png"] : null);

  if (pathname === "/favicon.ico") {
    response.writeHead(204).end();
    return;
  }
  if (!asset) {
    response.writeHead(404).end();
    return;
  }
  try {
    const [file, contentType] = asset;
    const source = file === "street-preview.json" ? await streetPreview()
      : pathname === spineRuntime ? await spineRuntimeSource() : await readFile(new URL(file, import.meta.url));
    const content = file === "index.html" && wsPort
      ? Buffer.from(source.toString("utf8").replace(
        '<meta name="longnight-ws-port" content="">', `<meta name="longnight-ws-port" content="${wsPort}">`,
      ))
      : source;
    const compressed = compressible && acceptsGzip(request.headers["accept-encoding"]);
    const body = compressed ? await zip(content) : content;
    response.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": body.length,
      ...(compressible ? { Vary: "Accept-Encoding" } : {}),
      ...(compressed ? { "Content-Encoding": "gzip" } : {}),
      "Cache-Control": "no-store",
    });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch (error) {
    if (error.code !== "ENOENT") console.error(error);
    response.writeHead(error.code === "ENOENT" ? 404 : 500).end();
  }
}).listen(port, host, () => {
  console.log(`LongNight client: http://${host}:${port}`);
});
