import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { startServer } from "../tooling/serve.mjs";

const buildRoot = fileURLToPath(new URL("../", import.meta.url));
const defaultBrowsers = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
];
const outputIndex = process.argv.indexOf("--evidence");
const output = outputIndex < 0 ? null : process.argv[outputIndex + 1];
if (outputIndex >= 0 && !output) throw new Error("需要提供凭据文件路径");

async function findBrowser() {
  for (const path of [process.env.REDIRECT_BUDGET_CHROMIUM, ...defaultBrowsers].filter(Boolean)) {
    try {
      await access(path);
      return path;
    } catch {
      continue;
    }
  }
  throw new Error("未找到 Chromium。请设置 REDIRECT_BUDGET_CHROMIUM 为本机程序路径。");
}

async function eventually(check, label) {
  const expires = Date.now() + 12000;
  while (Date.now() < expires) {
    const value = await check();
    if (value) return value;
    await wait(35);
  }
  throw new Error("等待超时：" + label);
}

class DevTools {
  constructor(socket) {
    this.socket = socket;
    this.next = 1;
    this.calls = new Map();
    this.errors = [];
    this.responses = [];
    socket.addEventListener("message", event => {
      const value = JSON.parse(event.data);
      if (value.id) {
        const call = this.calls.get(value.id);
        if (!call) return;
        this.calls.delete(value.id);
        if (value.error) call.reject(new Error(value.error.message));
        else call.resolve(value.result);
      } else if (value.method === "Runtime.exceptionThrown") {
        this.errors.push(value.params.exceptionDetails.exception?.description ?? value.params.exceptionDetails.text);
      } else if (value.method === "Network.responseReceived") {
        const { url, status, mimeType } = value.params.response;
        this.responses.push({ url, status, mimeType });
      }
    });
  }

  send(method, params = {}) {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.calls.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const value = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (value.exceptionDetails) {
      throw new Error(value.exceptionDetails.exception?.description ?? value.exceptionDetails.text);
    }
    return value.result.value;
  }

  async click(selector, phrase = "") {
    const target = await this.evaluate(`(() => {
      const matches = [...document.querySelectorAll(${JSON.stringify(selector)})];
      const match = matches.find(node => node.textContent.includes(${JSON.stringify(phrase)}));
      if (!match) return null;
      match.scrollIntoView({block:"center"});
      const rect = match.getBoundingClientRect();
      return {x: rect.x + rect.width / 2, y: rect.y + rect.height / 2};
    })()`);
    assert.ok(target, selector + " " + phrase);
    await this.send("Input.dispatchMouseEvent", { type: "mousePressed", ...target, button: "left", clickCount: 1 });
    await this.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...target, button: "left", clickCount: 1 });
  }

  waitFor(expression) {
    return eventually(() => this.evaluate(expression), expression);
  }
}

const executable = await findBrowser();
const scratch = join(buildRoot, ".browser-probe");
await mkdir(scratch, { recursive: true });
const sandbox = await mkdtemp(join(scratch, "run-"));
const downloads = join(sandbox, "downloads");
await mkdir(downloads);
const server = await startServer(0);
const chrome = spawn(executable, [
  "--headless=new",
  "--no-first-run",
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--remote-debugging-port=0",
  "--user-data-dir=" + sandbox,
  "--window-size=1366,900",
  "about:blank",
], { stdio: ["ignore", "ignore", "ignore"], windowsHide: true });
let chromeError = null;
chrome.on("error", error => { chromeError = error; });
const closed = new Promise(resolve => chrome.once("close", resolve));
let socket;
try {
  const port = await eventually(async () => {
    if (chromeError) throw chromeError;
    try {
      const content = await readFile(join(sandbox, "DevToolsActivePort"), "utf8");
      return Number(content.split(/\r?\n/)[0]);
    } catch {
      return false;
    }
  }, "本机 Chromium 调试端口");
  const endpoint = "http://127.0.0.1:" + port;
  const browser = await (await fetch(endpoint + "/json/version")).json();
  const tabs = await (await fetch(endpoint + "/json/list")).json();
  socket = new WebSocket(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  const client = new DevTools(socket);
  await client.send("Page.enable");
  await client.send("Network.enable");
  await client.send("Runtime.enable");
  await client.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  await client.send("Page.navigate", { url: server.url });

  const stages = [];
  const recordStage = async (step, selector = "#notice") => {
    const measured = await client.evaluate(`(() => ({
      atMs: performance.now(),
      view: document.querySelector("main").dataset.view,
      text: document.querySelector(${JSON.stringify(selector)}).innerText
    }))()`);
    stages.push({ step, ...measured });
  };
  await client.waitFor('document.documentElement.dataset.ready === "true" && document.readyState === "complete"');
  await recordStage("ready", "h2");
  const performanceEntries = await client.evaluate(`(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const resources = performance.getEntriesByType("resource");
    return {
      navigation: {
        responseEnd: nav.responseEnd,
        domContentLoaded: nav.domContentLoadedEventEnd,
        load: nav.loadEventEnd
      },
      resources: resources.map(item => ({
        name: item.name,
        initiatorType: item.initiatorType,
        bytes: item.encodedBodySize,
        transferSize: item.transferSize,
        startTime: item.startTime,
        responseEnd: item.responseEnd
      }))
    };
  })()`);
  assert.ok(performanceEntries.resources.some(entry => entry.name.endsWith("/app/desk/main.js") && entry.bytes > 0));

  const nav = async view => {
    await client.click('#primary-nav a[href="#' + view + '"]');
    await client.waitFor('document.querySelector("main")?.dataset.view === ' + JSON.stringify(view));
  };
  const contains = (selector, phrase) => client.waitFor(
    'document.querySelector(' + JSON.stringify(selector) + ')?.innerText.includes(' + JSON.stringify(phrase) + ')',
  );
  await nav("help");
  await client.click("#publish-article");
  await contains("#notice", "签发号 1");
  await recordStage("published-first");
  await client.click(".choice", "柜台领取说明");
  await client.click("#publish-article");
  await contains("#notice", "签发号 2");
  await recordStage("published-second");
  await nav("packet");
  await client.click("#seal-packet");
  await contains("#notice", "交付号 1");
  await recordStage("sealed");
  await client.click(".folded > summary", "交付 1 ·");
  await client.click(".secondary", "下载这次交付的清单");
  const manifestPath = await eventually(async () =>
    (await readdir(downloads)).find(name => name === "starter-kit-1.json"), "交付清单下载");
  const raw = await readFile(join(downloads, manifestPath));
  const manifest = JSON.parse(raw);
  assert.equal(manifest.units, 6);
  assert.equal(manifest.documents.length, 4);
  assert.equal(manifest.documents.find(doc => doc.page === "delivery" && doc.section === "index").sources.length, 2);
  await recordStage("downloaded", "h2");
  await nav("deliveries");
  await client.click("button", "复审并下载交付清单");
  await contains("#notice", "当期复审通过");
  await eventually(async () =>
    (await readdir(downloads)).includes("starter-kit-1-current.json"), "当期复审交付清单");
  await recordStage("reissued-delivery");

  await nav("history");
  await client.click(".choice", "资料领取卡");
  await client.click("#accept-bookmark");
  await contains("#notice", "同一名称指向不同页面");
  await recordStage("ambiguous-held");
  await client.click(".choice", "入门导览卡");
  await client.click("#accept-bookmark");
  await contains("#notice", "认领号 1");
  await recordStage("accepted");
  await client.click("#open-bookmark");
  await contains("main", "定位到 start");
  await recordStage("reopened");

  await nav("catalog");
  await client.click(".folded > summary", "变更页面状态");
  const stateChange = await client.evaluate(`(() => {
    const detail = [...document.querySelectorAll("details")].find(node => node.firstChild.textContent === "变更页面状态");
    detail.querySelector("select").value = "paused";
    detail.querySelector("input").value = "浏览器核对暂停";
    return detail.open;
  })()`);
  assert.equal(stateChange, true);
  await client.click("button", "预览变更影响");
  await contains("main", "改为暂缓");
  await recordStage("previewed-route-impact", "main");
  await client.click("button", "保存状态");
  await contains("#notice", "浏览器核对暂停");
  await nav("continuity");
  await contains("main", "必需引用受限");
  await nav("deliveries");
  await client.click("button", "复审并下载交付清单");
  await contains("#notice", "投放目的地失效");
  await recordStage("reissue-held");
  await nav("history");
  await client.click("#open-bookmark");
  await contains("#notice", "暂停使用");
  await recordStage("held-after-state-change");
  await client.send("Page.reload");
  await client.waitFor('document.documentElement.dataset.ready === "true" && document.readyState === "complete"');
  await contains("main", "当前受限");
  const persisted = await client.evaluate(`(() => {
    const data = JSON.parse(localStorage.getItem("redirect-budget.desk.v1"));
    return {editions:data.editions.length, deliveries:data.shipments.length, receipts:data.history.receipts.length, events:data.events.length};
  })()`);
  assert.deepEqual(persisted, { editions: 2, deliveries: 1, receipts: 1, events: 10 });
  await recordStage("reload-retained-state", "h2");

  assert.deepEqual(client.errors, []);
  assert.ok(client.responses.every(response => response.url.startsWith(server.url)));
  assert.ok(server.requests.every(request => request.status === 200));
  const evidence = {
    capturedAt: new Date().toISOString(),
    browser: browser.Browser,
    userAgent: browser["User-Agent"],
    executable,
    transport: "Chrome DevTools Protocol on Windows loopback, fresh browser profile",
    origin: server.url,
    ...performanceEntries,
    stages,
    persisted,
    download: { name: manifestPath, bytes: raw.length, units: manifest.units, documents: manifest.documents.length },
    responses: client.responses,
    serverRequests: server.requests,
    pageErrors: client.errors,
  };
  if (output) await writeFile(output, JSON.stringify(evidence, null, 2) + "\n");
  console.log(JSON.stringify({
    browser: evidence.browser,
    resources: evidence.resources.length,
    bytes: evidence.resources.reduce((sum, item) => sum + item.bytes, 0),
    stages: stages.length,
    persisted,
    download: evidence.download,
    pageErrors: client.errors.length,
  }));
} finally {
  socket?.close();
  chrome.kill();
  await Promise.race([closed, wait(1500)]);
  await server.close();
  await rm(sandbox, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
}
