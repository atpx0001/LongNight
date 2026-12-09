import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 8080);
const wsPort = process.env.LONGNIGHT_WS_PORT;
if (wsPort && (!/^\d{1,5}$/.test(wsPort) || Number(wsPort) < 1 || Number(wsPort) > 65535)) {
  throw new Error("LONGNIGHT_WS_PORT must be a valid port number");
}
const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/art/v2/support-classes-art.json", ["../art/v2/support-classes-art.json", "application/json; charset=utf-8"]],
]);

createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }

  const pathname = (request.url || "").split("?")[0];
  const asset = files.get(pathname) ??
    (/^\/dist\/[a-z-]+\.js$/.test(pathname) ? [pathname.slice(1), "text/javascript; charset=utf-8"] : null) ??
    (/^\/shared\/bots\/(?:roles\/)?[a-z-]+\.mjs$/.test(pathname) ? [".." + pathname, "text/javascript; charset=utf-8"] : null) ??
    (/^\/art\/v2\/(?:sprites(?:\/anim)?|scene|fx|ui)\/[a-z_-]+\.png$/.test(pathname) ? [".." + pathname, "image/png"] : null);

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
    const source = await readFile(new URL(file, import.meta.url));
    const content = file === "index.html" && wsPort
      ? Buffer.from(source.toString("utf8").replace(
        '<meta name="longnight-ws-port" content="">', `<meta name="longnight-ws-port" content="${wsPort}">`,
      ))
      : source;
    response.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": content.length,
      "Cache-Control": "no-store",
    });
    response.end(request.method === "HEAD" ? undefined : content);
  } catch (error) {
    if (error.code !== "ENOENT") console.error(error);
    response.writeHead(error.code === "ENOENT" ? 404 : 500).end();
  }
}).listen(port, host, () => {
  console.log(`LongNight client: http://${host}:${port}`);
});
