// Check the new games-list flow + capture the mobile screenshots for it.
// usage: node tests/flowcheck.mjs <base-url> <outdir>
import { launch } from "../tools/cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.argv[2] || "http://127.0.0.1:8901";
const outdir = process.argv[3] || "/tmp/shots";
mkdirSync(outdir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const b = await launch({ width: 390, height: 844, dsf: 2 });

async function clearStorage() {
  await b.send("Storage.clearDataForOrigin", { origin: base, storageTypes: "local_storage" }, b.S);
  await b.send("Network.clearBrowserCache", {}, b.S).catch(() => {});
}

async function shot(name, { w = 390, h = 844, dsf = 2, url, script = "", scroll = 0, wait = 1400, fresh = true } = {}) {
  await b.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dsf, mobile: w < 600 }, b.S);
  if (fresh) await clearStorage();
  await b.go(url, wait);
  if (script) {
    const r = await b.evalJS(script);
    if (r !== undefined) console.log(name, "->", r);
    await sleep(700);
  }
  if (scroll) {
    await b.evalJS(`document.documentElement.style.scrollBehavior='auto'; window.scrollTo(0,${scroll}); 1`);
    await sleep(500);
  }
  const s = await b.send("Page.captureScreenshot", { format: "png" }, b.S);
  const p = `${outdir}/${name}.png`;
  writeFileSync(p, Buffer.from(s.data, "base64"));
  console.log("shot", p);
}

const NL = "String.fromCharCode(10)";

// 0. self test (leaves a saved cart behind, so every shot below clears storage first)
await b.send("Emulation.setDeviceMetricsOverride", { width: 420, height: 900, deviceScaleFactor: 1, mobile: false }, b.S);
await b.go(base + "/index.html?selftest=1", 3200);
await sleep(2600);
const st = await b.evalJS(`(() => {
  const pre = document.querySelector('#selftest');
  return JSON.stringify({ title: document.title, text: pre ? pre.textContent : 'NO SELFTEST' });
})()`);
const parsed = JSON.parse(st);
console.log("=== SELFTEST", parsed.title, "|", parsed.text.split("\n")[0]);
const fails = parsed.text.split("\n").filter((l) => l.startsWith("FAIL"));
console.log("FAILS:", fails.length ? "\n" + fails.join("\n") : "none");

// a) entering the games list on a clean profile: no package applied
await shot("flow-a-games-list", {
  url: base + "/index.html",
  script: `(() => {
    document.documentElement.style.scrollBehavior='auto';
    location.hash='#catalog';
    document.getElementById('catalog').scrollIntoView({block:'start'});
    const M = window.ME400;
    return JSON.stringify({
      mode: M.state.mode,
      modeChosen: M.state.modeChosen,
      pkgBarHidden: document.getElementById('pkgBar').hidden,
      priceLineHidden: document.getElementById('priceLine').hidden,
      catSuggestHidden: document.getElementById('catSuggest').hidden,
      catSub: document.getElementById('catSub').textContent.slice(0,70),
      ladder: document.querySelector('#grid .card .ladder').innerText.split(${NL}).join(' | '),
      cartOpen: document.getElementById('cart').classList.contains('open')
    });
  })()`,
  wait: 1800
});

// b) games added, cart still closed
await shot("flow-b-two-games", {
  url: base + "/index.html",
  script: `(() => {
    document.documentElement.style.scrollBehavior='auto';
    location.hash='#catalog';
    const cards=[...document.querySelectorAll('#grid .card')];
    cards[0].querySelector('.add').click();
    cards[1].querySelector('.add').click();
    document.getElementById('catalog').scrollIntoView({block:'start'});
    const M=window.ME400;
    return JSON.stringify({
      items: M.state.items,
      cartOpen: document.getElementById('cart').classList.contains('open'),
      badge: document.getElementById('cartCount').textContent,
      mode: M.state.mode, total: M.totals().total,
      suggest: document.getElementById('catSuggest').innerText.split(${NL}).join(' | '),
      toast: document.getElementById('toast').textContent
    });
  })()`,
  wait: 1600
});

// c) cart open, way back to keep choosing + the type switch
await shot("flow-c-cart-open", {
  url: base + "/index.html",
  script: `(() => {
    document.documentElement.style.scrollBehavior='auto';
    location.hash='#catalog';
    const cards=[...document.querySelectorAll('#grid .card')];
    cards[0].querySelector('.add').click();
    cards[1].querySelector('.add').click();
    document.getElementById('cartBtn').click();
    return JSON.stringify({
      cartOpen: document.getElementById('cart').classList.contains('open'),
      cartMoreHidden: document.getElementById('cartMore').hidden,
      switchers: [...document.querySelectorAll('#cartMode [data-mode-pick]')].map(x=>x.textContent+':'+x.getAttribute('aria-pressed')),
      grand: document.getElementById('grandTotal').textContent
    });
  })()`,
  wait: 1600
});

// d) the package suggestion line in the games list (his picks cost more than the package)
await shot("flow-d-suggest-package", {
  url: base + "/index.html",
  script: `(() => {
    document.documentElement.style.scrollBehavior='auto';
    location.hash='#catalog';
    const M=window.ME400;
    const pick=(n,max)=>window.ME400_GAMES.filter(g=>typeof g.size==='number'&&g.size>0&&g.size<max).slice(0,n).map(g=>g.id);
    const ids=pick(12,25);
    M.state.items=ids.slice(); M.state.mode='standalone'; M.state.modeChosen=true;
    M.renderAll(); M.renderCatalog();
    document.getElementById('catalog').scrollIntoView({block:'start'});
    const el=document.getElementById('catSuggest');
    return JSON.stringify({hidden: el.hidden, text: el.innerText.split(${NL}).join(' | '),
      hasButton: !!el.querySelector('[data-suggest-pkg]'), mode: M.state.mode, total: M.totals().total, size: M.totals().size});
  })()`,
  wait: 1600
});

// e) quiet line when his own picks are cheaper (no button, no push)
await shot("flow-e-suggest-picks", {
  url: base + "/index.html",
  script: `(() => {
    document.documentElement.style.scrollBehavior='auto';
    location.hash='#catalog';
    const M=window.ME400;
    const ids=[...document.querySelectorAll('#grid .card')].slice(0,3).map(c=>c.getAttribute('data-id'));
    M.state.items=ids.slice(); M.state.mode='standalone'; M.state.modeChosen=true;
    M.renderAll(); M.renderCatalog();
    document.getElementById('catalog').scrollIntoView({block:'start'});
    const el=document.getElementById('catSuggest');
    return JSON.stringify({hidden: el.hidden, text: el.innerText.split(${NL}).join(' | '),
      hasButton: !!el.querySelector('[data-suggest-pkg]'), mode: M.state.mode, total: M.totals().total});
  })()`,
  wait: 1600
});

// f) the suggestion button switches him to the package, his games stay
const switched = await b.evalJS(`(() => {
  const M=window.ME400;
    const pick=(n,max)=>window.ME400_GAMES.filter(g=>typeof g.size==='number'&&g.size>0&&g.size<max).slice(0,n).map(g=>g.id);
  const ids=pick(12,25);
  M.state.items=ids.slice(); M.state.mode='standalone'; M.state.modeChosen=true;
  M.renderAll(); M.renderCatalog();
  document.getElementById('catalog').scrollIntoView({block:'start'});
  const btn=document.querySelector('#catSuggest [data-suggest-pkg]');
  const before=M.state.items.slice();
  btn.click();
  return JSON.stringify({mode:M.state.mode, pkg:M.state.pkg, total:M.totals().total,
    kept: JSON.stringify(before)===JSON.stringify(M.state.items),
    pkgBarHidden: document.getElementById('pkgBar').hidden,
    suggestHidden: document.getElementById('catSuggest').hidden,
    cartOpen: document.getElementById('cart').classList.contains('open')});
})()`);
console.log("suggest button ->", switched);
await sleep(800);
{
  const s = await b.send("Page.captureScreenshot", { format: "png" }, b.S);
  writeFileSync(`${outdir}/flow-f-suggest-applied.png`, Buffer.from(s.data, "base64"));
  console.log("shot", `${outdir}/flow-f-suggest-applied.png`);
}

// f2) a longer cart: the keep-choosing button stays at the top, above the list
await shot("flow-h-cart-many", {
  url: base + "/index.html",
  script: `(() => {
    document.documentElement.style.scrollBehavior='auto';
    location.hash='#catalog';
    const M=window.ME400;
    const ids=[...document.querySelectorAll('#grid .card')].slice(0,12).map(c=>c.getAttribute('data-id'));
    M.state.items=ids.slice(); M.state.mode='standalone'; M.state.modeChosen=true;
    M.renderAll(); M.renderCatalog();
    document.getElementById('cartBtn').click();
    const more=document.getElementById('cartMore');
    const r=more.getBoundingClientRect();
    return JSON.stringify({cartOpen: document.getElementById('cart').classList.contains('open'),
      moreHidden: more.hidden, moreTop: Math.round(r.top), moreVisible: r.top>0 && r.bottom < window.innerHeight,
      rows: document.querySelectorAll('#cartList .ci').length, grand: document.getElementById('grandTotal').textContent});
  })()`,
  wait: 1600
});

// g) keep choosing from the cart -> back to the list with the cart kept
await b.evalJS(`(() => { document.getElementById('cartBtn').click(); return 1; })()`);
await sleep(700);
const back = await b.evalJS(`(() => {
  document.getElementById('cartMoreGo').click();
  return JSON.stringify({cartOpen: document.getElementById('cart').classList.contains('open'),
    hash: location.hash, items: window.ME400.state.items.length,
    badge: document.getElementById('cartCount').textContent});
})()`);
console.log("keep-choosing ->", back);
await sleep(800);
{
  const s = await b.send("Page.captureScreenshot", { format: "png" }, b.S);
  writeFileSync(`${outdir}/flow-g-back-to-list.png`, Buffer.from(s.data, "base64"));
  console.log("shot", `${outdir}/flow-g-back-to-list.png`);
}

await b.close();
process.exit(0);
