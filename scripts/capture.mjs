#!/usr/bin/env node
/**
 * CDP screenshot + overflow probe for the Gambit Ledger design-system run.
 * Requires Chrome/Edge headless with remote debugging on port 9222:
 *   chrome --headless=new --remote-debugging-port=9222 --user-data-dir=<tmp> about:blank
 *
 * Usage:
 *   node scripts/capture.mjs --out <png> [--width 1440] [--height 900]
 *     [--theme light|dark] [--tab Analytics] [--url http://127.0.0.1:5173/]
 *     [--full] [--probe]
 *
 * The app has no router; tabs are store-driven, so --tab clicks the matching
 * nav button. Colour scheme is emulated, which the theme bootstrap honours
 * via matchMedia. No clicks perform writes (navigation only).
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) {
    const key = args[i].slice(2);
    opt[key] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : 'true';
  }
}

const url = opt.url || 'http://127.0.0.1:5173/';
const width = Number(opt.width || 1440);
const height = Number(opt.height || 900);
const theme = opt.theme || 'light';
const out = opt.out || '.design-system/captures/probe.png';
const tab = opt.tab || null;
const fullPage = opt.full === 'true';
const probe = opt.probe === 'true';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pageWsUrl() {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const res = await fetch('http://127.0.0.1:9222/json/list');
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      /* chrome not up yet */
    }
    await sleep(500);
  }
  throw new Error('No page target on CDP port 9222. Is headless Chrome running with --remote-debugging-port=9222?');
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) {
      throw new Error(`evaluate failed: ${result.exceptionDetails.text} ${JSON.stringify(result.exceptionDetails.exception?.description ?? '')}`);
    }
    return result.result.value;
  }
}

async function main() {
  const ws = new WebSocket(await pageWsUrl());
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const cdp = new Cdp(ws);

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  const mediaFeatures = [{ name: 'color-scheme', value: theme }];
  if (opt['reduced-motion'] === 'true') {
    mediaFeatures.push({ name: 'prefers-reduced-motion', value: 'reduce' });
  }
  await cdp.send('Emulation.setEmulatedMedia', { features: mediaFeatures });

  await cdp.send('Page.navigate', { url });
  for (let attempt = 0; attempt < 40; attempt++) {
    const ready = await cdp.evaluate(`document.readyState === 'complete'`).catch(() => false);
    if (ready) break;
    await sleep(400);
  }
  // Pin the requested theme explicitly; the bootstrap script honours it on reload.
  await cdp.evaluate(
    `try { localStorage.setItem('gambit-theme', ${JSON.stringify(theme)}); } catch (e) {}`,
  ).catch(() => null);
  await cdp.send('Page.reload', { ignoreCache: true });
  for (let attempt = 0; attempt < 40; attempt++) {
    const ready = await cdp.evaluate(`document.readyState === 'complete'`).catch(() => false);
    if (ready) break;
    await sleep(400);
  }
  await cdp.evaluate(`document.fonts.ready.then(() => true)`).catch(() => null);
  await sleep(900);

  if (tab) {
    const clicked = await cdp.evaluate(
      `(() => {
        const wanted = ${JSON.stringify(tab.toLowerCase())};
        const btns = [...document.querySelectorAll('nav[aria-label="Primary"] button')];
        const target = btns.find((b) => (b.getAttribute('aria-label') || b.textContent || '').trim().toLowerCase().includes(wanted));
        if (!target) return 'not-found:' + btns.map((b) => b.getAttribute('aria-label') || b.textContent.trim()).join('|');
        target.click();
        return 'clicked:' + (target.getAttribute('aria-label') || target.textContent.trim());
      })()`,
    );
    console.log(`tab: ${clicked}`);
    await sleep(1800);
    await cdp.evaluate(`document.fonts.ready.then(() => true)`).catch(() => null);
  }

  if (opt.click) {
    const clicked = await cdp.evaluate(
      `(() => {
        const wanted = ${JSON.stringify(String(opt.click).toLowerCase())};
        const btns = [...document.querySelectorAll('button')].filter((b) => b.offsetParent !== null);
        const target = btns.find((b) => (b.getAttribute('aria-label') || b.textContent || '').trim().toLowerCase().includes(wanted));
        if (!target) return 'not-found';
        target.click();
        return 'clicked:' + (target.getAttribute('aria-label') || target.textContent.trim());
      })()`,
    );
    console.log(`click: ${clicked}`);
    await sleep(1200);
  }

  if (probe) {
    const report = await cdp.evaluate(`(() => {
      const vw = window.innerWidth;
      const overflowing = [];
      for (const el of document.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > vw + 1) {
          overflowing.push(el.tagName.toLowerCase() + '.' + (typeof el.className === 'string' ? el.className.split(' ').slice(0, 2).join('.') : '') + '@' + Math.round(r.right));
          if (overflowing.length >= 12) break;
        }
      }
      return {
        innerWidth: vw,
        docScrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
        hScroll: document.documentElement.scrollWidth > vw + 1,
        overflowing,
        title: document.title,
      };
    })()`);
    console.log(`probe: ${JSON.stringify(report)}`);
  }

  let shotParams = { format: 'png' };
  if (fullPage) {
    const metrics = await cdp.send('Page.getLayoutMetrics');
    const size = metrics.cssContentSize || metrics.contentSize;
    shotParams = {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: size.width, height: Math.min(size.height, 12000), scale: 1 },
    };
  }
  const shot = await cdp.send('Page.captureScreenshot', shotParams);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log(`saved ${out} (${width}x${height}, ${theme}${tab ? ', tab=' + tab : ''}${fullPage ? ', full' : ''})`);
  ws.close();
  process.exit(0);
}

main().catch((error) => {
  console.error(`capture failed: ${error.message}`);
  process.exit(1);
});
