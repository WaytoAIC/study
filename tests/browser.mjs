// 给 tests/ 用的无头 Chrome：打开仓里的页面，量真实排版。不装任何依赖。
// 断外网：代理指到一个没人听的端口，只有 127.0.0.1 通。单独打开的课页会上报一次访问，放出去就把线上访客数加 1。
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

/* 本机的 Chrome 在哪，没装就是 undefined。装在别处的用 BROWSER_EXE 指 */
export const CHROME = [process.env.BROWSER_EXE, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']
  .find(path => path && existsSync(path));

const within = (seconds, what, work) => {
  let timer; const late = new Promise((_, bad) => { timer = setTimeout(() => bad(new Error(`${what}：${seconds} 秒没动静`)), seconds * 1000); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

/* 本地小服务，只给 root 里的文件。先认到真文件再比：里面的快捷方式指到外面，也不给 */
export async function serve(root) {
  const inside = await realpath(root) + sep;
  const server = createServer(async (req, res) => {
    try {
      const file = await realpath(join(inside, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
      if (!file.startsWith(inside)) throw new Error('出了仓');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return server;
}

export async function openBrowser() {
  if (!CHROME) throw new Error('没找到 Chrome，装一个，或者用 BROWSER_EXE 指给我');
  const server = await serve(fileURLToPath(new URL('..', import.meta.url)));

  /* 走管道不走端口：测试进程没了，管道一断 Chrome 自己退，不会留在后台 */
  const profile = await mkdtemp(join(tmpdir(), 'study-test-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--use-mock-keychain', '--no-first-run',
    '--hide-scrollbars', '--disable-background-networking', '--proxy-server=http://127.0.0.1:9', ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const [, , , input, output] = chrome.stdio, waiting = new Map(), listeners = new Set();
  const gone = new Promise(ok => chrome.on('error', ok).on('exit', ok));
  let dead = false;
  gone.then(() => { dead = true; waiting.forEach(([, bad]) => bad(new Error('Chrome 退出了'))); waiting.clear(); });
  input.on('error', () => {});
  let rest = '', seq = 0;
  output.setEncoding('utf8').on('data', chunk => {
    const parts = (rest + chunk).split('\0'); rest = parts.pop();
    for (const msg of parts.map(p => JSON.parse(p))) {
      const [ok, bad] = waiting.get(msg.id) || []; waiting.delete(msg.id);
      if (ok) msg.error ? bad(new Error(msg.error.message)) : ok(msg.result);
      else listeners.forEach(fn => fn(msg));
    }
  });
  const send = (method, params, sessionId) => new Promise((ok, bad) => {
    if (dead) return bad(new Error('Chrome 退出了'));
    waiting.set(++seq, [ok, bad]); input.write(JSON.stringify({ id: seq, method, params, sessionId }) + '\0');
  });

  const close = async () => {
    chrome.kill(); await gone; server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  await within(60, 'Chrome 启动', send('Browser.getVersion')).catch(async e => { await close(); throw e; });

  const outside = [];   // 外网真回了话的地址，应该一直是空的
  return {
    close,
    outside,
    /* 开一个标签页。before 是每页最先跑的脚本 */
    async tab(before) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const cmd = (method, params) => send(method, params, sessionId);
      let loaded;
      listeners.add(({ sessionId: from, method, params }) => {
        if (from !== sessionId) return;
        if (method === 'Page.loadEventFired') loaded?.();
        if (method === 'Page.javascriptDialogOpening') cmd('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});   // 弹窗不点掉，页面就卡住
        if (method === 'Network.responseReceived' && /^(https?|wss?):\/\/(?!127\.0\.0\.1:)/.test(params.response.url)) outside.push(params.response.url);
      });
      await cmd('Page.enable'); await cmd('Network.enable');
      await cmd('Emulation.setFocusEmulationEnabled', { enabled: true });   // 不然后台标签页的动画不走
      await cmd('Page.addScriptToEvaluateOnNewDocument', { source: before });
      return {
        /* 按 [宽, 高] 打开 path，在页面里跑 fn，拿回它的结果。竖着的按手机、平板来。给了 from，就先按 from 打开，再转过来 */
        run: (path, size, fn, from = size) => within(60, path, (async () => {
          const turn = ([width, height]) => cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < height });
          const done = new Promise(ok => { loaded = ok; });
          await turn(from);
          await cmd('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/${path}` });
          await done;
          if (from !== size) await turn(size);
          const { result, exceptionDetails: bad } = await cmd('Runtime.evaluate', { expression: `(${fn})()`, awaitPromise: true, returnByValue: true });
          if (bad) throw new Error(`${path}: ${bad.exception?.description || bad.text}`);
          return result.value;
        })())
      };
    }
  };
}
