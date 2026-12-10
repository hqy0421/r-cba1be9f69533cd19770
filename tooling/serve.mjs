import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

export async function startServer(port) {
  const root = new URL("../dist/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("build-index.json", root), "utf8"));
  const assets = new Map();
  for (const [path, hash] of Object.entries(manifest.files)) {
    const content = await readFile(new URL(path, root));
    if (createHash("sha256").update(content).digest("hex") !== hash) {
      throw new Error("Build bytes differ from index: " + path);
    }
    assets.set("/" + path, { content, type: TYPES[path.slice(path.lastIndexOf("."))] });
  }
  assets.set("/", assets.get("/index.html"));
  const requests = [];
  const server = createServer((request, response) => {
    const asset = assets.get(request.url);
    const readable = request.method === "GET" || request.method === "HEAD";
    const status = !readable ? 405 : asset ? 200 : 404;
    if (requests.length >= 1000) requests.shift();
    requests.push({ path: request.url, method: request.method, status, bytes: asset?.content.length ?? 0 });
    response.setHeader("Cache-Control", "no-store");
    if (status !== 200) {
      response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
      response.end(status === 404 ? "没有这个本站资源。" : "仅支持读取本站资源。");
      return;
    }
    response.writeHead(200, {
      "Content-Type": asset.type,
      "Content-Length": asset.content.length,
      "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    response.end(request.method === "HEAD" ? undefined : asset.content);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    url: "http://127.0.0.1:" + server.address().port + "/",
    requests,
    close: () => new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.REDIRECT_BUDGET_PORT ?? 4173);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid loopback port");
  const server = await startServer(port);
  console.log("RedirectBudget · " + server.url);
}
