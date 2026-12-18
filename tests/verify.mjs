// Verify the ME400 build: run the self-test, exercise both cart modes, capture screenshots.
// usage: node tests/verify.mjs <base-url> <outdir> [tag]
import { launch } from "../tools/cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.argv[2] || "http://127.0.0.1:8899";
const outdir = process.argv[3] || "/tmp/shots";
const tag = process.argv[4] || "folder";
mkdirSync(outdir, { recursive: true });

const results = [];
const b = await launch({ width: 390, height: 844, dsf: 2 });

async function shot(name, { w = 390, h = 844, dsf = 2, url, script = "", scroll = 0, wait = 1500 } = {}) {
  await b.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dsf, mobile: w < 600 }, b.S);
  await b.go(url, wait);
  if (script) {
    const r = await b.evalJS(script);
    if (r !== undefined) results.push({ name: name + " :: script", value: r });
    await new Promise(r => setTimeout(r, 600));
  }
  if (scroll) {
    await b.evalJS(`document.documentElement.style.scrollBehavior='auto'; window.scrollTo(0,${scroll}); 1`);
    await new Promise(r => setTimeout(r, 500));
  }
  const s = await b.send("Page.captureScreenshot", { format: "png" }, b.S);
  const p = `${outdir}/${tag}-${name}.png`;
  writeFileSync(p, Buffer.from(s.data, "base64"));
  results.push({ name, file: p });
}

// 1. self test on the folder build
await b.send("Emulation.setDeviceMetricsOverride", { width: 420, height: 900, deviceScaleFactor: 1, mobile: false }, b.S);
await b.go(base + "/index.html?selftest=1", 3000);
await new Promise(r => setTimeout(r, 2200));
const st = await b.evalJS(`(() => {
  const pre = document.querySelector('#selftest');
  const imgs = [...document.querySelectorAll('.thumb-img')];
  return JSON.stringify({
    title: document.title,
    text: pre ? pre.textContent : 'NO SELFTEST',
    imgs: imgs.length,
    imgsOk: imgs.filter(i => i.complete && i.naturalWidth > 0).length,
    imgsBroken: imgs.filter(i => !(i.complete && i.naturalWidth > 0)).map(i => i.getAttribute('src')),
    hasPackageCopy: document.body.innerText.includes('داخل الباقة') || document.body.innerText.includes('مش بالواحدة'),
    ladder: [...document.querySelectorAll('.card .ladder')].slice(0,1).map(e => e.innerText.replace(/\\n/g,' | '))
  });
})()`);
results.push({ selftest: JSON.parse(st) });

// 2. cart maths, both modes
const maths = await b.evalJS(`(async () => {
  const M = window.ME400, out = {};
  function reset(){ M.state.items.length = 0; M.state.name=''; }
  reset(); M.setMode('standalone'); M.add('hades');
  out.one = { total: M.totals().total, unit: M.totals().unit };
  M.add('stardew');
  out.two = { total: M.totals().total, unit: M.totals().unit, save: M.totals().save };
  M.add('sekiro');
  out.three = { total: M.totals().total, unit: M.totals().unit };
  reset(); M.setMode('package'); M.setPkg('1tb'); M.add('gow-ragnarok'); M.add('gt7');
  out.pkg1tb = { total: M.totals().total, size: M.totals().size, over: M.totals().over };
  M.setPkg('500');
  out.pkg500 = { total: M.totals().total, size: M.totals().size, over: M.totals().over };
  out.cardLadder = document.querySelector('.card .ladder').innerText.replace(/\\n/g,' | ');
  out.cartGrand = document.querySelector('#grandTotal').textContent;
  reset(); M.setMode('standalone');
  return JSON.stringify(out);
})()`);
results.push({ maths: JSON.parse(maths) });

// 3. mobile screenshots
await shot("m1-hero", { url: base + "/index.html" });
await shot("m2-catalog", { url: base + "/index.html", scroll: 1250 });
await shot("m3-catalog-lower", { url: base + "/index.html", scroll: 2400 });
await shot("m4-cart-standalone", {
  url: base + "/index.html?mode=standalone&add=hades,stardew",
  script: "window.ME400.renderAll(); document.getElementById('cartBtn').click(); 1"
});
await shot("m5-cart-package", {
  url: base + "/index.html?mode=package&pkg=1tb&add=gow-ragnarok,gt7,hades",
  script: "window.ME400.renderAll(); document.getElementById('cartBtn').click(); 1"
});
await shot("m6-packages", { url: base + "/index.html", scroll: 780 });
await shot("m7-no-result", {
  url: base + "/index.html",
  script: "const s=document.querySelector('#search'); s.value='FIFA 25'; s.dispatchEvent(new Event('input')); setTimeout(()=>document.querySelector('#empty').scrollIntoView({block:'center'}),150); 1"
});
await shot("m8-maintenance", {
  url: base + "/index.html?maint=safemode&code=CE-34788-0&scroll=maintenance"
});
await shot("m9-before-leave", {
  url: base + "/index.html?maint=syserror&scroll=beforeYouLeave"
});
await shot("m10-cart-package-quiet", {
  url: base + "/index.html?mode=package&pkg=500&add=gow-ragnarok,gt7,re-village",
  script: "window.ME400.renderAll(); document.getElementById('cartBtn').click(); 1"
});
await shot("m11-fitter", {
  url: base + "/index.html?scroll=fitter",
  script: "document.getElementById('fitGo').click(); setTimeout(()=>document.querySelector('#fitOut').scrollIntoView({block:'center'}),150); 1"
});
await shot("m12-over-limit", {
  url: base + "/index.html?mode=package&pkg=500&add=gow-ragnarok,gt7,re-village,batman-ak,witcher-3,horizon-zd,dying-light-2",
  script: "window.ME400.renderAll(); document.getElementById('cartBtn').click(); 1"
});

// 4. desktop
await shot("d1-full", { w: 1440, h: 950, dsf: 1, url: base + "/index.html", scroll: 1150 });
await shot("d2-cart", {
  w: 1440, h: 950, dsf: 1,
  url: base + "/index.html?mode=standalone&add=hades,stardew,sekiro",
  script: "window.ME400.renderAll(); document.getElementById('cartBtn').click(); 1"
});
await shot("d3-maintenance", {
  w: 1440, h: 1000, dsf: 1,
  url: base + "/index.html?maint=restart&scroll=maintenance"
});
await shot("d4-no-result", {
  w: 1440, h: 950, dsf: 1,
  url: base + "/index.html",
  script: "const s=document.querySelector('#search'); s.value='Silent Hill'; s.dispatchEvent(new Event('input')); setTimeout(()=>document.querySelector('#empty').scrollIntoView({block:'center'}),150); 1"
});

// 5. new flows: missing game + maintenance (both must stay out of the cart)
const flows = await b.evalJS(`(() => {
  const M = window.ME400, out = {};
  M.state.items.length = 0; M.add('hades'); M.add('stardew'); M.setMode('standalone');
  const before = M.state.items.slice().join(',');
  M.view.q = 'FIFA 25'; M.view.genre = '__all'; M.renderCatalog();
  const link = document.querySelector('#missBtn').href;
  out.missing = {
    href: link,
    text: decodeURIComponent(link.split('text=')[1]),
    rawHasSpecial: (function (r) { return r.indexOf(' ') !== -1 || r.indexOf('"') !== -1 || r.indexOf('#') !== -1; })(link.slice(link.indexOf('?text=') + 6)),
    cartUnchanged: M.state.items.join(',') === before,
    emptyVisible: !document.querySelector('#empty').hidden
  };
  out.missingEncoded = (() => {
    M.view.q = 'A "B" & C #1 100% عربى'; M.renderCatalog();
    const h = document.querySelector('#missBtn').href;
    return { roundTrip: new URLSearchParams(h.split('?')[1]).get('text') };
  })();
  M.view.q = ''; M.renderCatalog();
  M.maint.symptom = ''; M.maint.code = ''; M.renderMaint();
  out.maintDisabled = document.querySelector('#maintGo').disabled;
  M.maint.symptom = 'safemode'; M.maint.code = 'CE-34788-0'; M.renderMaint();
  out.maint = {
    enabled: !document.querySelector('#maintGo').disabled,
    text: M.maintMessage(),
    link: M.maintLink(),
    cartUnchanged: M.state.items.join(',') === before
  };
  out.maintOutsideCart = !document.querySelector('#cart').contains(document.querySelector('#maintenance'));
  out.trustPanel = document.querySelector('#beforeYouLeave').innerText.split(String.fromCharCode(10)).join(' | ');
  out.reviews = document.querySelectorAll('.review-stars, .testimonial, blockquote').length;
  return JSON.stringify(out);
})()`);
results.push({ flows: JSON.parse(flows) });

writeFileSync(`${outdir}/${tag}-results.json`, JSON.stringify(results, null, 1));
console.log(JSON.stringify(results.filter(r => !r.file && !r.name), null, 1));
await b.close();
process.exit(0);
