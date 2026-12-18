// Minimal CDP screenshot driver (no external deps).
// usage: node shoot.mjs <out.png> <width> <height> <url> [dsf] [scrollY|selector] [script]
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const [out, w, h, url, dsf = "2", scroll = "", script = ""] = process.argv.slice(2);
const PORT = 9300 + Math.floor(Math.random() * 400);

const chrome = spawn("google-chrome", [
  "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
  "--disable-dev-shm-usage", `--remote-debugging-port=${PORT}`,
  "--user-data-dir=/tmp/cdp-" + PORT, "about:blank"
], { stdio: "ignore" });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function getJSON(path) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}${path}`);
      if (r.ok) return await r.json();
    } catch {}
    await sleep(150);
  }
  throw new Error("chrome did not start");
}

const version = await getJSON("/json/version");
const ws = new WebSocket(version.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const events = [];

ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  } else if (msg.method) events.push(msg);
});

await new Promise((res, rej) => {
  ws.addEventListener("open", res);
  ws.addEventListener("error", rej);
});

function send(method, params = {}, sessionId) {
  const mid = ++id;
  return new Promise((resolve, reject) => {
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
  });
}

const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const S = sessionId;

await send("Page.enable", {}, S);
await send("Runtime.enable", {}, S);
await send("Emulation.setDeviceMetricsOverride", {
  width: +w, height: +h, deviceScaleFactor: +dsf, mobile: +w < 600
}, S);

await send("Page.navigate", { url }, S);
await sleep(900);

if (script) {
  const r = await send("Runtime.evaluate", { expression: script, awaitPromise: true, returnByValue: true }, S);
  if (r.exceptionDetails) console.error("script error:", JSON.stringify(r.exceptionDetails));
  else if (r.result && r.result.value !== undefined) console.log(String(r.result.value));
  await sleep(500);
}

if (scroll) {
  await send("Runtime.evaluate", { expression: "document.documentElement.style.scrollBehavior='auto'" }, S);
  const expr = /^\d+$/.test(scroll)
    ? `window.scrollTo(0, ${scroll})`
    : `(()=>{const el=document.querySelector(${JSON.stringify(scroll)}); if(el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70); return window.scrollY;})()`;
  await send("Runtime.evaluate", { expression: expr, returnByValue: true }, S);
  await sleep(600);
}

const shot = await send("Page.captureScreenshot", {
  format: "png",
  captureBeyondViewport: scroll === "full"
}, S);
writeFileSync(out, Buffer.from(shot.data, "base64"));
console.log("wrote", out);

ws.close();
chrome.kill();
process.exit(0);
