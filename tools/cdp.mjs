// Tiny CDP helper library (no external deps).
import { spawn } from "node:child_process";

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function launch({ width = 1280, height = 900, dsf = 1 } = {}) {
  const PORT = 9300 + Math.floor(Math.random() * 400);
  const chrome = spawn("google-chrome", [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
    "--disable-dev-shm-usage", `--remote-debugging-port=${PORT}`,
    "--user-data-dir=/tmp/cdp-" + PORT, "about:blank"
  ], { stdio: "ignore" });

  async function getJSON(path) {
    for (let i = 0; i < 80; i++) {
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

  const listeners = [];
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    } else if (msg.method) {
      for (const fn of listeners) { try { fn(msg); } catch {} }
    }
  });
  function on(fn) { listeners.push(fn); }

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
  const { sessionId: S } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, S);
  await send("Runtime.enable", {}, S);
  await send("Emulation.setDeviceMetricsOverride",
    { width, height, deviceScaleFactor: dsf, mobile: width < 600 }, S);

  async function go(url, wait = 1200) {
    await send("Page.navigate", { url }, S);
    await sleep(wait);
  }
  async function evalJS(expression) {
    const r = await send("Runtime.evaluate",
      { expression, awaitPromise: true, returnByValue: true }, S);
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result && r.result.value;
  }
  async function close() {
    try { ws.close(); } catch {}
    chrome.kill();
  }
  return { send, go, evalJS, close, S, on, ws };
}
