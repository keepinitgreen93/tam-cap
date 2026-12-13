// biome-ignore-all lint: manual test harness, not shipped
// Comet/Chromium harness for the TAM Cap extension (manual, not part of CI).
// usage: node scripts/comet-repro.mjs <browser.exe> <extension dir> [simple|chris] [waitMs]
// env: NOFLAGS=1 keeps the real screen picker (no auto-select flags); MODE=camera|fullscreen;
//   CAP_KEY/CAP_UID/CAP_ORG run against the real server (creates a real video) instead of the mock;
//   STOP=1 stops and waits for upload; SHOT+SHOTPS=scripts/screenshot-screens.ps1 saves a screenshot;
//   LOADCDP=1 loads the extension over CDP (branded Chrome ignores --load-extension).
// Place the browser window on the SECOND display (--window-position=1950,40) and never print CAP_KEY.

import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const [,, exe, extPath, variant = "chris", waitMs = "12000"] = process.argv;
const calls = [];
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const chunks = []; for await (const c of req) chunks.push(c);
  const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"Authorization, Content-Type, Content-Range","Access-Control-Allow-Methods":"DELETE, GET, OPTIONS, POST, PUT","Access-Control-Expose-Headers":"ETag"};
  if (req.method === "OPTIONS") { res.writeHead(204, cors); res.end(); return; }
  calls.push(`${req.method} ${url.pathname}`);
  const j = (code, b) => { res.writeHead(code, {...cors, "Content-Type":"application/json"}); res.end(JSON.stringify(b)); };
  if (url.pathname === "/capture.html") { res.writeHead(200, {"Content-Type":"text/html"}); res.end("<title>Cap E2E Capture Target</title><body style='background:#123'><button id=b style='font-size:40px' onclick=\"navigator.mediaDevices.getDisplayMedia({video:true}).then(s=>{document.title='GDM-OK '+s.getVideoTracks().length},e=>{document.title='GDM-ERR '+e.name})\">share</button><canvas id=c width=800 height=400></canvas><script>let f=0;setInterval(()=>{const x=document.getElementById('c').getContext('2d');x.fillStyle='hsl('+(f++*5%360)+',80%,50%)';x.fillRect(0,0,800,400)},30)</script>"); return; }
  if (url.pathname === "/api/extension/bootstrap") return j(200,{user:{id:"u",email:"t@t.test"},organization:{id:"o",name:"O"},plan:{isPro:true,maxRecordingSeconds:null}});
  if (url.pathname === "/api/extension/instant-recordings" && req.method==="POST") return j(200,{id:"repro1",shareUrl:`${origin}/share/repro1`,upload:{type:"multipart"}});
  if (url.pathname === "/api/upload/multipart/initiate") return j(200,{uploadId:"up",provider:"s3"});
  if (url.pathname === "/api/upload/multipart/presign-part") return j(200,{presignedUrl:`${origin}/mock-s3/p`,provider:"s3"});
  if (url.pathname.startsWith("/mock-s3/")) { res.writeHead(200,{...cors,ETag:'"e"'}); res.end(); return; }
  if (url.pathname === "/api/upload/multipart/complete") return j(200,{success:true,processingStarted:true});
  return j(200,{success:true});
});
await new Promise(r => server.listen(0,"127.0.0.1",r));
const mockOrigin = `http://127.0.0.1:${server.address().port}`;
const REAL = !!process.env.CAP_KEY;
const origin = REAL ? "https://videos.trulyauthenticmarketing.com" : mockOrigin;
const mock = mockOrigin;

const profile = mkdtempSync(path.join(tmpdir(), "capext-repro-"));
const ctx = await chromium.launchPersistentContext(profile, {
  executablePath: exe, headless: false, viewport: null, timeout: 60000,
  ignoreDefaultArgs: ["--disable-extensions"],
  args: [
    ...(process.env.LOADCDP ? [] : [`--disable-extensions-except=${extPath}`, `--load-extension=${extPath}`]),
    "--disable-features=DisableLoadExtensionCommandLineSwitch",
    "--window-position=1950,40", "--window-size=1200,800",
    ...(process.env.NOFLAGS ? ["--use-fake-device-for-media-stream"] : ["--allow-http-screen-capture","--auto-select-desktop-capture-source=Cap E2E Capture Target",
    "--auto-select-tab-capture-source-by-title=Cap E2E Capture Target","--enable-usermedia-screen-capturing","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]),
    "--autoplay-policy=no-user-gesture-required",
    "--no-first-run","--enable-unsafe-extension-debugging","--no-default-browser-check",
  ],
});
const out = (...a) => console.log(...a);
try {
  out("browser version:", ctx.browser()?.version());
  if (process.env.LOADCDP) { const cs = await ctx.browser().newBrowserCDPSession(); const r = await cs.send("Extensions.loadUnpacked",{path: extPath}); out("loadUnpacked id", r.id); }
  const extId = "ffocnmodhfclminiaapbfapkehcppkga";
  const boot = await ctx.newPage(); await new Promise(r=>setTimeout(r,2500));
  for (let i=0;i<6;i++){ try { await boot.goto(`chrome-extension://${extId}/options.html`); break; } catch(e){ out("goto retry", String(e).slice(0,80)); await new Promise(r=>setTimeout(r,1500)); } }
  const sw = boot; out("ext", extId);
  ctx.on("console", m => out("[console]", m.type(), m.text().slice(0,300)));

  let camId = null;
  if (process.env.MODE === "camera") { camId = await boot.evaluate(async () => { const st = await navigator.mediaDevices.getUserMedia({video:true}); st.getTracks().forEach(t=>t.stop()); const dv = await navigator.mediaDevices.enumerateDevices(); return dv.find(x=>x.kind==="videoinput")?.deviceId ?? null; }); out("camera device found:", !!camId); }
  const settings = variant === "chris" ? {
    apiBaseUrl: origin, capture:{recordingMode:"fullscreen",camera:null,microphone:null},
    countdown:{enabled:true,seconds:3}, microphone:{deviceId:null,enabled:true}, microphoneWarning:{enabled:true},
    sounds:{enabled:true}, systemAudio:{enabled:true},
    webcam:{deviceId:null,enabled:true,mirror:false,position:"bottom-left",shape:"round",size:230}
  } : {
    apiBaseUrl: origin, capture:{recordingMode:"fullscreen",camera:null,microphone:null},
    countdown:{enabled:false,seconds:3}, microphone:{deviceId:null,enabled:false}, microphoneWarning:{enabled:false},
    sounds:{enabled:false}, systemAudio:{enabled:false},
    webcam:{deviceId:null,enabled:false,mirror:false,position:"bottom-left",shape:"round",size:230}
  };
  if (camId) { settings.webcam.deviceId = camId; settings.capture.recordingMode = "camera"; settings.capture.camera = {deviceId:camId,groupId:null,label:"fake",updatedAt:Date.now()}; }
  await sw.evaluate(async ({settings, origin, key, uid, org}) => {
    await chrome.storage.local.clear();
    await chrome.storage.local.set({
      "cap-extension-auth": {apiOrigin:origin, authApiKey:key, userId:uid},
      "cap-extension-bootstrap-cache": {bootstrap:{user:{id:uid,email:"ciglesia@productchamp.io"},organization:{id:org,name:"O"},plan:{isPro:true,maxRecordingSeconds:null}},cachedAt:Date.now()},
      "cap-extension-settings": settings,
      "cap-extension-media-access": {camera:true,microphone:true,updatedAt:Date.now()},
    });
  }, {settings, origin, key: process.env.CAP_KEY||"k", uid: process.env.CAP_UID||"u", org: process.env.CAP_ORG||"o"});
  const cap = await ctx.newPage(); await cap.goto(`${mock}/capture.html`); await cap.bringToFront();
  const msgr = boot;
  await cap.bringToFront();
  if (process.env.PAGEGDM) {
    await cap.click("#b");
    await new Promise(r=>setTimeout(r,2500));
    execFileSync("powershell.exe",["-NoProfile","-ExecutionPolicy","Bypass","-File",process.env.SHOTPS,process.env.SHOT]);
    out("page title after click:", await cap.title());
    throw new Error("done pagegdm");
  }
  const t0 = Date.now();
  const send = (m) => msgr.evaluate(m => new Promise(res => chrome.runtime.sendMessage(m, r => res(chrome.runtime.lastError ? {lastError: chrome.runtime.lastError.message} : r))), m);
  const startP = send({target:"service-worker", type:"start-recording", mode: process.env.MODE || "fullscreen"});
  let done = false; startP.then(r => { done = true; out(`start-recording response after ${Date.now()-t0}ms:`, JSON.stringify(r)?.slice(0,400)); });
  if (process.env.SHOT) { await new Promise(r=>setTimeout(r,Number(process.env.SHOT_DELAY||3500))); try{ execFileSync("powershell.exe",["-NoProfile","-ExecutionPolicy","Bypass","-File",process.env.SHOTPS,process.env.SHOT]); out("screenshot saved"); }catch(e){out("shot fail",String(e).slice(0,200));} }
  const end = Date.now() + Number(waitMs);
  let last = "";
  while (Date.now() < end) {
    await new Promise(r => setTimeout(r, 1000));
    const s = await send({target:"service-worker", type:"get-recording-status"}).catch(e => ({err:String(e)}));
    const line = JSON.stringify(s?.status ?? s).slice(0,200);
    if (line !== last) { out(`t+${Date.now()-t0}ms status:`, line); last = line; }
  }
  out("start response returned:", done);
  if (process.env.STOP) {
    const r = await send({target:"service-worker", type:"stop-recording"}); out("stop:", JSON.stringify(r).slice(0,300));
    for (let i=0;i<40;i++){ await new Promise(r=>setTimeout(r,1500)); const s2=await send({target:"service-worker", type:"get-recording-status"}); const l=JSON.stringify(s2?.status).replace(/(authApiKey|token)[^,]*/g,"$1:<r>").slice(0,260); out("post-stop:", l); if (["completed","error","idle"].includes(s2?.status?.phase)) break; }
  }
  out("server calls:", calls.join(" | "));
  const offs = ctx.pages().concat(ctx.backgroundPages?.() ?? []).map(p => p.url()); out("pages:", offs);
} finally {
  await ctx.close().catch(()=>{}); server.close(); try { rmSync(profile,{recursive:true,force:true}); } catch {}
}
