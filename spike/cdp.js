'use strict';
// Minimal CDP driver for PresenterDeck debugging.
// usage: node spike/cdp.js list
//        node spike/cdp.js eval "<js expression>" [targetSubstr]
//        node spike/cdp.js shot <outfile> [targetSubstr]
const fs = require('fs');
const path = require('path');

const PORT = process.env.PD_CDP_PORT || '9222';

async function targets() {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  return r.json();
}

async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch (e) { return; }
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(JSON.stringify(msg.error)));
      else res(msg.result);
    }
  };
  const send = (method, params) => new Promise((res, rej) => {
    const mid = ++id;
    pending.set(mid, { res, rej });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  return { ws, send };
}

async function pick(sub) {
  const list = await targets();
  const pages = list.filter((t) => t.type === 'page');
  if (!sub) return pages[0];
  const hit = pages.find((p) => (p.url || '').includes(sub) || (p.title || '').includes(sub));
  return hit || pages[0];
}

(async () => {
  const [cmd, a1, a2] = process.argv.slice(2);
  if (cmd === 'list') {
    const list = await targets();
    for (const t of list) console.log(t.type, '|', t.title, '|', t.url);
    return;
  }
  const target = await pick(a2 || (cmd === 'shot' ? 'console' : ''));
  const { ws, send } = await connect(target);
  try {
    if (cmd === 'errors') {
      const errs = [];
      ws.addEventListener('message', (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.method === 'Runtime.exceptionThrown') {
          const d = m.params.exceptionDetails;
          errs.push((d.text || '') + ' @' + (d.lineNumber + 1) + ':' + (d.columnNumber + 1) +
            ' ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
        }
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
          errs.push('console.error: ' + m.params.args.map((a) => a.value || a.description || '').join(' '));
        }
      });
      await send('Runtime.enable');
      await send('Page.enable');
      await send('Page.reload', { ignoreCache: true });
      await new Promise((r) => setTimeout(r, 4000));
      console.log(JSON.stringify(errs, null, 1));
      return;
    }
    if (cmd === 'mouse') {
      // mouse x1 y1 x2 y2 [target] : press, drag, release in CSS pixels
      const rest = process.argv.slice(3);
      const nums = rest.filter((s) => /^-?\d+(\.\d+)?$/.test(s)).map(Number);
      const [x1, y1, x2, y2] = nums;
      const steps = 12;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= steps; i++) {
        const x = x1 + ((x2 - x1) * i) / steps;
        const y = y1 + ((y2 - y1) * i) / steps;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
      console.log('mouse', x1, y1, '->', x2, y2);
      return;
    }
    if (cmd === 'click') {
      const [x, y] = process.argv.slice(3).map(Number);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
      console.log('click', x, y);
      return;
    }
    if (cmd === 'eval') {
      const r = await send('Runtime.evaluate', {
        expression: a1,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      });
      if (r.exceptionDetails) {
        console.error('EXCEPTION', JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
      } else {
        console.log(JSON.stringify(r.result.value, null, 2));
      }
    } else if (cmd === 'drag') {
      // node spike/cdp.js drag <absPath> [type: file|dir]
      const file = path.resolve(a1);
      const items = [{ mimeType: 'application/octet-stream', data: '', title: path.basename(file), baseURL: '' }];
      const dragData = { items, files: [file], dragOperationsMask: 1 };
      const pts = [[300, 120], [360, 160], [420, 200]];
      await send('Input.dispatchDragEvent', { type: 'dragEnter', x: 420, y: 200, data: dragData });
      await send('Input.dispatchDragEvent', { type: 'dragOver', x: 420, y: 200, data: dragData });
      await send('Input.dispatchDragEvent', { type: 'drop', x: 420, y: 200, data: dragData });
      await new Promise((r) => setTimeout(r, 1200));
      const st = await send('Runtime.evaluate', { expression: "JSON.stringify({toast:(document.querySelector('#toast')||{}).textContent, mask:(document.querySelector('#dropMask')||{}).hidden})", returnByValue: true });
      console.log(st.result.value);
    } else if (cmd === 'click') {
      const x = Number(a1 || 700), y = Number(a2 || 400);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await new Promise((r) => setTimeout(r, 60));
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      console.log('clicked', x, y);
    } else if (cmd === 'reload') {
      await send('Page.reload', { ignoreCache: true });
      console.log('reloaded', target.title);
    } else if (cmd === 'focus') {
      await send('Page.bringToFront');
      console.log('focused', target.title);
    } else if (cmd === 'key') {
      const k = String(a1 || 'space').toLowerCase();
      const map = {
        space: { key: ' ', code: 'Space', text: ' ', windowsVirtualKeyCode: 32 },
        right: { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 },
        left: { key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 },
        down: { key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
        up: { key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 },
        pagedown: { key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34 },
        pageup: { key: 'PageUp', code: 'PageUp', windowsVirtualKeyCode: 33 },
        enter: { key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 },
        escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
        b: { key: 'b', code: 'KeyB', text: 'b', windowsVirtualKeyCode: 66 },
        w: { key: 'w', code: 'KeyW', text: 'w', windowsVirtualKeyCode: 87 },
        f5: { key: 'F5', code: 'F5', windowsVirtualKeyCode: 116 },
      };
      const ev = map[k];
      if (!ev) { console.error('unknown key', k); process.exitCode = 2; return; }
      const times = Math.max(1, Number(a2 || 1) || 1);
      for (let i = 0; i < times; i++) {
        await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown' }, ev));
        await new Promise((r) => setTimeout(r, 80));
        await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, ev));
        await new Promise((r) => setTimeout(r, 700));
      }
      console.log('sent', k, times);
    } else if (cmd === 'shot') {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      const out = path.resolve(a1);
      fs.writeFileSync(out, Buffer.from(r.data, 'base64'));
      console.log('saved', out);
    } else {
      console.error('unknown command', cmd);
      process.exitCode = 2;
    }
  } finally {
    ws.close();
  }
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
