import { createRequire } from "module";
// tiny stand-in for AbortController, which 2017 TV browsers (Chrome 47) don't have
// Firebase sets up some BigInt numbers when it loads (only used for rare number types the TV never reads).
// 2017 TVs have no BigInt, so give them a plain-number stand-in so loading doesn't stop.
const BIGINT_SHIM = "if(typeof BigInt==='undefined'){(function(){function B(v){return Number(v);}B.asUintN=function(b,v){return Number(v);};B.asIntN=function(b,v){return Number(v);};B.prototype={};window.BigInt=B;})();}";
const ABORT_SHIM = "if(typeof AbortController==='undefined'){(function(){function S(){this.aborted=false;this.onabort=null;this._l=[];}S.prototype.addEventListener=function(t,f){if(t==='abort')this._l.push(f);};S.prototype.removeEventListener=function(t,f){this._l=this._l.filter(function(x){return x!==f;});};function A(){this.signal=new S();}A.prototype.abort=function(){var s=this.signal;if(s.aborted)return;s.aborted=true;var e={type:'abort',target:s};if(s.onabort)s.onabort(e);s._l.slice().forEach(function(f){f(e);});};window.AbortController=A;window.AbortSignal=S;})();}";
// Builds:  www/   -> Brian's app (bundled into the APK, and also served at /me/ on the website)
//          site/  -> website: family page at /, Brian's web version at /me/
// Test build with fake data (no Firebase):  node build.mjs --mock  -> test/
import * as esbuild from "esbuild";
import { cpSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const mock = process.argv.includes("--mock");
const mockPlugin = { name: "mock", setup(b) { b.onResolve({ filter: /\/data\.js$/ }, a => ({ path: resolve(a.resolveDir, a.path.replace("data.js", "data-mock.js")) })); } };
const APP_VERSION = (process.env.GITHUB_SHA || "dev").slice(0, 7);
const opts = { define: { __APP_VERSION__: JSON.stringify(APP_VERSION) }, bundle: true, minify: !mock, format: "iife", target: ["es2020", "chrome90", "safari15"], plugins: mock ? [mockPlugin] : [], logLevel: "warning" };

// fonts (bundled so the app looks right offline)
const fontDir = "node_modules/@fontsource/atkinson-hyperlegible/files";
mkdirSync("www/fonts", { recursive: true });
for (const w of [400, 700]) cpSync(`${fontDir}/atkinson-hyperlegible-latin-${w}-normal.woff2`, `www/fonts/ah-${w}.woff2`);
writeFileSync("www/fonts.css", [400, 700].map(w => `@font-face{font-family:"Atkinson Hyperlegible";font-style:normal;font-weight:${w};font-display:swap;src:url(fonts/ah-${w}.woff2) format("woff2")}`).join("\n"));

const out = mock ? "test" : "site";
rmSync(out, { recursive: true, force: true });
await esbuild.build({ ...opts, entryPoints: ["src/brian.js"], outfile: mock ? "test/me/app.js" : "www/app.js" });
if (!mock) { mkdirSync(`${out}/me`, { recursive: true }); cpSync("www", `${out}/me`, { recursive: true }); }
else { for (const f of ["index.html", "style.css", "fonts.css", "fonts"]) cpSync(`www/${f}`, `test/me/${f}`, { recursive: true }); }
await esbuild.build({ ...opts, entryPoints: ["src/family.js"], outfile: `${out}/app.js` });
// TV calendar
mkdirSync(`${out}/tv`, { recursive: true });
// The TV page also runs on older TV browsers (Fire TV Silk, Hisense): built for older Chrome so new syntax is rewritten
await esbuild.build({ ...opts, target: ["es2017", "chrome64"], entryPoints: ["src/tv.js"], outfile: `${out}/tv/app.js` });
// TV browsers are often years old (Samsung smart TVs from 2017 (Tizen 3) run Chrome 47, which only allows let, const and class in strict mode, so everything goes down to plain ES5; older Fire TV Sticks too).
// Babel rewrites the TV page down to that level, and the polyfills add the missing built-ins (Promise.allSettled,
// Object.fromEntries, globalThis…). Only the TV page gets this; the family app stays modern and lean.
{
  const babel = (await import("@babel/core")).default, f = `${out}/tv/app.js`;
  const r = babel.transformSync(readFileSync(f, "utf8"), { babelrc: false, configFile: false, compact: !mock, sourceType: "script",
    presets: [["@babel/preset-env", { targets: "chrome 38, safari 9", modules: false, bugfixes: true }]] });
  const req = createRequire(import.meta.url);
  writeFileSync(f, readFileSync(req.resolve("core-js-bundle/minified.js"), "utf8") + "\n" + readFileSync(req.resolve("regenerator-runtime/runtime.js"), "utf8") + "\n" + BIGINT_SHIM + "\n" + ABORT_SHIM + "\n" + r.code);
  // guard: the TV page must stay plain ES5, or old TVs show a blank screen again
  try { (await import("acorn")).parse(readFileSync(f, "utf8"), { ecmaVersion: 5, sourceType: "script" }); }
  catch (e) { throw new Error(`The TV page has code too new for old TV browsers (at ${JSON.stringify(e.loc)}): ${e.message}`); }
}
cpSync("tv/index.html", `${out}/tv/index.html`);
cpSync("tv/keepawake.mp4", `${out}/tv/keepawake.mp4`); // tiny silent video that keeps Fire TV (Silk) awake
for (const f of ["fonts.css", "fonts"]) cpSync(`www/${f}`, `${out}/tv/${f}`, { recursive: true });
cpSync("tv/fonts", `${out}/tv/fonts`, { recursive: true }); // Montserrat + Open Sans (SIL OFL) for Nicole's TV design
cpSync("family/index.html", `${out}/index.html`);
for (const f of ["manifest.webmanifest", "sw.js", "icons", "app.css", "ocr", "404.html"]) cpSync(`family/${f}`, `${out}/${f}`, { recursive: true });
for (const f of ["style.css", "fonts.css", "fonts"]) cpSync(`www/${f}`, `${out}/${f}`, { recursive: true });
writeFileSync(`${out}/.nojekyll`, "");
writeFileSync(`${out}/version.json`, JSON.stringify({ version: APP_VERSION }));
// cache-busting: make browsers load the newest files after each update
const v = Date.now().toString(36);
for (const p of [`${out}/index.html`, `${out}/me/index.html`, `${out}/tv/index.html`]) {
  if (!existsSync(p)) continue;
  writeFileSync(p, readFileSync(p, "utf8").replace(/(href|src)="(app\.js|app\.css|style\.css|fonts\.css)"/g, `$1="$2?v=${v}"`)
    .replace("__VER__", new Date().toISOString().slice(0, 16).replace("T", " ") + " UK"));
}
console.log(`Built ${mock ? "test (mock data)" : "www/ and site/"}`);
