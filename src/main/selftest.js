'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(test, message, timeout = 12000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { try { if (await test()) return; } catch {} await wait(100); }
  throw new Error(message);
}
async function runSelfTest({ app, BrowserWindow, mediaDir, log }) {
  const steps = [], errors = [];
  app.on('web-contents-created', (_event, wc) => wc.on('console-message', (_event, _level, message) => {
    if (/ReferenceError|TypeError|SyntaxError/.test(String(message))) errors.push(String(message));
  }));
  let consoleWin;
  await until(() => {
    consoleWin = BrowserWindow.getAllWindows().find(w => /console/.test(w.webContents.getURL()));
    return !!consoleWin;
  }, 'Console window missing');
  const js = code => consoleWin.webContents.executeJavaScript(code);
  await until(() => js('typeof pd !== "undefined" && document.readyState === "complete"'), 'Preload not ready');
  const originalSettings = await js('pd.getState().then(s => s.settings)');
  const invoke = (method, ...args) => js('Promise.resolve(pd[' + JSON.stringify(method) + '](...' + JSON.stringify(args) + '))');
  const player = kind => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('/' + kind + '/'));
  const content = code => player('audience').webContents.executeJavaScript(code);
  const ready = selector => until(() => content('!!document.querySelector(".slide-layer.on .slide-frame").contentDocument?.querySelector(' + JSON.stringify(selector) + ')'), 'Slide not ready: ' + selector);
  const root = app.isPackaged ? process.resourcesPath : path.join(__dirname, '../..');
  async function check(name, fn) {
    try { await fn(); steps.push({ name, ok: true }); log('selftest', name, 'ok'); }
    catch (error) { steps.push({ name, ok: false, error: error.stack }); log('selftest', name, error.message); throw error; }
  }
  if (process.argv.includes('--display-test')) {
    const report = { at:new Date().toISOString(), ok:false, before:null, during:null, errors:[] };
    try {
      const before = await invoke('refreshDisplays');
      report.before = before.monitors.mode;
      assert.equal(report.before, 'extend', 'Display broker integration test requires an extended desktop');
      const broker = require('./display').requestDisplayBroker;
      const probe = await broker('status');
      report.broker = {ok:probe.ok, mode:probe.actualMode};
      assert.equal(probe.actualMode, 'extend');
      const unchanged = await broker('extend');
      assert.equal(unchanged.ok, true);
      assert.equal(unchanged.actualMode, 'extend');
      report.sameModeRequest = true;
      await invoke('setSettings', { mirrorPolicy:'stay', restoreDisplayMode:true, presenterOnSingleScreen:false });
      await invoke('openDeck', path.join(root, 'examples/minimal-3p'));
      const during = await invoke('getState');
      report.during = during.monitors.mode;
      report.duringScreens = during.displays.length;
      assert.equal(report.during, 'extend');
      assert.ok(report.duringScreens >= 2);
      await until(() => !!player('presenter') && !!player('audience'), 'Both presentation windows must open after extending');
      await until(() => player('audience').isVisible() && player('presenter').isVisible(), 'Both presentation windows must become visible');
      const screen = require('electron').screen;
      assert.notEqual(screen.getDisplayMatching(player('audience').getBounds()).id, screen.getDisplayMatching(player('presenter').getBounds()).id);
      report.windows = {
        audience: player('audience').getBounds(),
        presenter: player('presenter').getBounds(),
      };
      await invoke('stop');
      report.ok = true;
    } catch (error) { report.errors.push(error.stack || error.message); }
    finally {
      try { await invoke('stop'); } catch {}
      try { await invoke('setSettings', originalSettings); } catch {}
    }
    fs.writeFileSync(path.join(mediaDir,'display-selftest-report.json'),JSON.stringify(report,null,2));
    return report;
  }
  try {
    await invoke('setSettings', { mirrorPolicy: 'stay', presenterOnSingleScreen: true, restoreDisplayMode: false });
    await check('HTML startup and two views', async () => {
      await invoke('openDeck', path.join(root, 'examples/minimal-3p'));
      await until(() => player('audience') && player('presenter'), 'Player windows missing');
      await ready('h1');
      assert.equal((await invoke('getState')).session.total, 3);
      await until(() => player('presenter').webContents.executeJavaScript('typeof PDInteraction !== "undefined"'), 'Shared interaction missing');
    });
    await check('Navigation and in-page steps', async () => {
      await invoke('next'); let state = await invoke('getState');
      assert.equal(state.session.index, 2); assert.equal(state.session.step, 1);
      await ready('[data-step]');
      await invoke('next'); state = await invoke('getState'); assert.equal(state.session.step, 2);
      await invoke('prev'); state = await invoke('getState'); assert.equal(state.session.step, 1);
      await until(() => content('document.querySelector(".slide-layer.on .slide-frame").contentWindow.Deck.step === 1'), 'Audience step not synchronized');
    });
    await check('Thumbnail generation', async () => {
      await until(async () => (await invoke('deckThumbs')).filter(Boolean).length === 3, 'Thumbnails missing');
    });
    await check('Presenter overview strip jumps directly to a page', async () => {
      const pjs = code => player('presenter').webContents.executeJavaScript(code);
      await until(() => pjs('document.querySelectorAll("#thumbs .page-thumb").length === 3'), 'Overview must show all pages');
      await until(() => pjs('document.querySelectorAll("#thumbs .page-thumb.loaded").length === 3'), 'Overview thumbnails not loaded');
      assert.equal(await pjs('document.querySelector("#thumbsCard").hidden'), false);
      assert.equal(await pjs('document.querySelector("#thumbs .page-thumb.active")?.dataset.page'), '2');
      await pjs('document.querySelector("#thumbs .page-thumb[data-page=\\"3\\"]").click();void 0;');
      await until(async () => (await invoke('getState')).session.index === 3, 'Clicking a thumbnail did not jump to page 3');
      await until(() => pjs('document.querySelector("#thumbs .page-thumb.active")?.dataset.page === "3"'), 'Active thumbnail not highlighted');
      await pjs('document.querySelector("#thumbs .page-thumb[data-page=\\"1\\"]").click();void 0;');
      await until(async () => (await invoke('getState')).session.index === 1, 'Clicking a thumbnail did not jump back to page 1');
    });
    await check('End and previous navigation', async () => {
      await invoke('htmlGoto', 3); await invoke('next'); assert.equal((await invoke('getState')).session.ended, true);
      await invoke('prev'); assert.equal((await invoke('getState')).session.ended, false);
      await until(() => player('presenter').webContents.executeJavaScript('!document.querySelector("#nextCard").hidden'), 'Next preview not restored');
    });
    await check('Interactive click forwarding', async () => {
      await invoke('openDeck', path.join(root, 'examples/product-launch')); await invoke('htmlGoto', 11); await ready('#openModal');
      const position = await content('(() => { const f=document.querySelector(".slide-layer.on .slide-frame"), r=f.contentDocument.querySelector("#openModal").getBoundingClientRect(); return {x:(r.x+r.width/2)/f.contentWindow.innerWidth,y:(r.y+r.height/2)/f.contentWindow.innerHeight}; })()');
      await invoke('pageClick', position);
      await until(() => content('document.querySelector(".slide-layer.on .slide-frame").contentDocument.querySelector("#mask").classList.contains("on")'), 'Forwarded click failed');
      assert.equal((await invoke('getState')).session.index, 11);
    });
    await check('Interactive range forwarding', async () => {
      await invoke('openDeck', path.join(root, 'examples/motion-lab')); await invoke('htmlGoto', 6); await ready('#spd');
      // The existing startup broadcast runs at 700 ms and reapplies the slide's
      // initial step. Wait for it before testing an interactive user change.
      await wait(900);
      const position = await content('(() => { const f=document.querySelector(".slide-layer.on .slide-frame"), r=f.contentDocument.querySelector("#spd").getBoundingClientRect(); return {x:(r.x+r.width*0.8)/f.contentWindow.innerWidth,y:(r.y+r.height/2)/f.contentWindow.innerHeight,phase:"move"}; })()');
      assert.equal(await content('(() => { const f=document.querySelector(".slide-layer.on .slide-frame"), p=' + JSON.stringify(position) + '; return f.contentDocument.elementFromPoint(p.x*f.contentWindow.innerWidth,p.y*f.contentWindow.innerHeight)?.id; })()'), 'spd');
      const before = await content('document.querySelector(".slide-layer.on .slide-frame").contentDocument.querySelector("#spd").value');
      await invoke('pageDrag', position); await wait(100);
      const after = await content('document.querySelector(".slide-layer.on .slide-frame").contentDocument.querySelector("#spd").value');
      assert.notEqual(after, before);
    });
    await check('Blackout and ink overlay', async () => {
      await invoke('overlay', 'black');
      await until(async () => {
        const overlay = player('overlay');
        return overlay && await overlay.webContents.executeJavaScript('document.body.className') === 'mode-black';
      }, 'Black overlay did not activate');
      const overlay = player('overlay'); assert.ok(overlay);
      await invoke('overlay', 'clear'); await wait(100);
      if ((await invoke('getState')).layout.singleScreen) {
        // Single-screen ink is drawn locally in the audience window; no second ink window is created.
        await invoke('overlay', 'ink'); await wait(100);
        const drawing = await content(`(() => { const c = document.querySelector('#singleInk'); return { pointer: c.style.pointerEvents, cursor: c.style.cursor }; })()`);
        assert.deepEqual(drawing, { pointer: 'auto', cursor: 'crosshair' });
        await invoke('overlay', 'clear'); await wait(100);
        assert.equal(await content(`document.querySelector('#singleInk').style.pointerEvents`), 'none');
        return;
      }
      await invoke('overlay', 'ink'); await wait(200);
      await invoke('ink', { mode:'ink', type:'start', x:0.1, y:0.1 });
      await invoke('ink', { mode:'ink', type:'move', x:0.3, y:0.3 });
      await invoke('ink', { mode:'ink', type:'end', x:0.3, y:0.3 });
      await wait(100);
      const pixels=await overlay.webContents.executeJavaScript('(() => { const c=document.querySelector("#ink"); return c.getContext("2d").getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0); })()');
      assert.equal(pixels,true); await invoke('overlay','clear');
    });
    await check('PDF fallback navigation', async () => {
      const pdf = app.isPackaged ? path.join(root,'selftest/sample.pdf') : path.join(root,'test/fixtures/sample.pdf');
      await invoke('openPdf',pdf); assert.equal((await invoke('getState')).session.kind,'pdf');
      await until(() => content('!!document.querySelector(".slide-layer.on .slide-frame").contentDocument?.querySelector("iframe")'), 'PDF frame missing');
      await invoke('next'); assert.equal((await invoke('getState')).session.index,2);
      const response = await fetch((await player('audience').webContents.executeJavaScript('location.origin')) + '/__pdeck/pdfdata');
      assert.equal(response.status,200); assert.ok((await response.arrayBuffer()).byteLength > 1000);
    });
    await check('Stop and reopen HTML', async () => {
      await invoke('stop'); assert.equal((await invoke('getState')).session,null);
      await invoke('openDeck',path.join(root,'examples/minimal-3p')); await ready('h1');
      const image=await player('presenter').webContents.capturePage(); fs.writeFileSync(path.join(mediaDir,'selftest-presenter.png'),image.toPNG());
      await invoke('stop');
    });
    await check('Single-screen tools and pointer exit', async () => {
      const win = new BrowserWindow({show:false, webPreferences:{contextIsolation:false}});
      try {
        await win.loadURL('about:blank');
        await win.webContents.executeJavaScript(`window.testCalls=[];window.pd={
          onOverlay:cb=>window.testOverlay=cb,onState:cb=>window.testState=cb,onSlide:cb=>window.testSlide=cb,
          getState:async()=>({layout:{singleScreen:true},session:{kind:'html'}}),
          overlay:mode=>window.testCalls.push(mode),stop:()=>window.testCalls.push('stop'),
          prev:()=>window.testCalls.push('prev'),next:()=>window.testCalls.push('next')};void 0;`);
        await win.webContents.executeJavaScript(fs.readFileSync(path.join(root, app.isPackaged ? 'app.asar/src/renderer/audience/single-tools.js' : 'src/renderer/audience/single-tools.js'),'utf8'));
        const result = await win.webContents.executeJavaScript(`(async()=>{
          await Promise.resolve();
          const bar=document.querySelector('#singleTools'), ink=document.querySelector('#singleInk');
          document.querySelector('#singleToolsHotspot').dispatchEvent(new PointerEvent('pointerenter'));
          const shown=!bar.hidden && bar.classList.contains('visible');
          bar.querySelector('[data-mode=ink]').click();
          const drawing=ink.style.pointerEvents==='auto';
          ink.dispatchEvent(new PointerEvent('pointerdown',{clientX:100,clientY:100,pointerId:1}));
          ink.dispatchEvent(new PointerEvent('pointermove',{clientX:140,clientY:140,pointerId:1}));
          ink.dispatchEvent(new PointerEvent('pointerup',{pointerId:1}));
          const painted=ink.getContext('2d').getImageData(Math.round(120*devicePixelRatio),Math.round(120*devicePixelRatio),1,1).data[3]>0;
          bar.querySelector('[data-mode=laser]').click();
          ink.dispatchEvent(new PointerEvent('pointermove',{clientX:200,clientY:150}));
          const laser=!document.querySelector('#singleLaser').hidden;
          ink.dispatchEvent(new MouseEvent('contextmenu',{cancelable:true}));
          const exited=ink.style.pointerEvents==='none' && testCalls.at(-1)==='clear';
          const nav=document.querySelector('#singleNav'),navHot=document.querySelector('#singleNavHotspot');
          // A fresh first page: previous is disabled; after moving forward both buttons work.
          testState({layout:{singleScreen:true},session:{kind:'html',index:1}});
          const firstPrevDisabled=nav.querySelector('[data-nav=prev]').disabled;
          testState({layout:{singleScreen:true},session:{kind:'html',index:2}});
          const navAtStart=!nav.hidden && !navHot.hidden && !nav.classList.contains('visible');
          navHot.dispatchEvent(new PointerEvent('pointerenter'));
          const navShown=nav.classList.contains('visible');
          nav.querySelector('[data-nav=next]').click();
          const nextWorked=testCalls.at(-1)==='next';
          nav.querySelector('[data-nav=prev]').click();
          const prevWorked=testCalls.at(-1)==='prev';
          // Page-internal steps can also be rewound on page 1.
          testState({layout:{singleScreen:true},session:{kind:'html',index:1,step:2}});
          const stepPrevEnabled=!nav.querySelector('[data-nav=prev]').disabled;
          await new Promise(resolve=>setTimeout(resolve,1550));
          const navAutoHidden=!nav.classList.contains('visible');
          testState({layout:{singleScreen:false},session:{}});
          return {shown,drawing,painted,laser,exited,dualHidden:bar.hidden,firstPrevDisabled,navAtStart,navShown,nextWorked,prevWorked,stepPrevEnabled,navAutoHidden,navDualHidden:nav.hidden&&navHot.hidden};
        })()`);
        assert.deepEqual(result,{shown:true,drawing:true,painted:true,laser:true,exited:true,dualHidden:true,firstPrevDisabled:true,navAtStart:true,navShown:true,nextWorked:true,prevWorked:true,stepPrevEnabled:true,navAutoHidden:true,navDualHidden:true});
      } finally { win.destroy(); }
    });
    await check('HTML editor source save and both draft previews', async () => {
      const folder=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pd-editor-app-'));
      let editWin;
      try {
        fs.cpSync(path.join(root,'examples/minimal-3p'),folder,{recursive:true});
        await invoke('editDeck',folder);
        editWin=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/__editor/ui/'));
        assert.ok(editWin);
        const editJS=code=>editWin.webContents.executeJavaScript(code);
        const origin=new URL(editWin.webContents.getURL()).origin;
        const preview=kind=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().startsWith(origin+'/__pdeck/'+kind+'/'));
        const audienceJS=code=>preview('audience').webContents.executeJavaScript(code);
        await until(()=>editJS('!!document.querySelector("#canvas").contentDocument?.querySelector("h1")'),'Editor canvas missing');
        await editJS('document.querySelector("#canvas").contentDocument.querySelector("h1").click();document.querySelector("#text").value="修改后的标题";document.querySelector("#applyText").click();void 0;');
        await until(()=>editJS('document.querySelector("#canvas").contentDocument?.querySelector("h1")?.textContent === "修改后的标题"'),'Text edit did not reach draft');
        await editJS('document.querySelector("#canvas").contentDocument.querySelector("h1").click();document.querySelector("#effect").value="left";document.querySelector("#motionStep").value="2";document.querySelector("#applyMotion").click();void 0;');
        await until(()=>editJS('document.querySelector("#canvas").contentDocument?.querySelector("h1")?.dataset.pdEffect === "left"'),'Motion edit missing');
        await editJS('document.querySelector("#notes").value="草稿演讲备注";document.querySelector("#notes").dispatchEvent(new Event("input"));document.querySelector("#both").click();void 0;');
        await until(()=>!!preview('audience')&&!!preview('presenter'),'Draft preview windows missing');
        await until(()=>preview('presenter').webContents.executeJavaScript('document.querySelector("#notes").textContent === "草稿演讲备注"'),'Presenter draft notes missing');
        try {await until(()=>audienceJS('document.querySelector(".slide-layer.on .slide-frame").contentDocument?.querySelector("h1")?.textContent === "修改后的标题"'),'Audience draft text missing');}
        catch(error){throw Error(error.message+' '+await audienceJS('JSON.stringify({url:document.querySelector(".slide-layer.on .slide-frame")?.src,body:document.querySelector(".slide-layer.on .slide-frame")?.contentDocument?.body?.innerText,html:document.body.innerHTML.slice(-800)})'));}
        const opacity=()=>audienceJS('getComputedStyle(document.querySelector(".slide-layer.on .slide-frame").contentDocument.querySelector("h1")).opacity');
        await until(async()=>Number(await opacity())<.01,'Draft element must be hidden before its step');
        await audienceJS('pd.htmlNext()');
        try{await until(async()=>Number(await opacity())>.99,'Draft step animation did not play');}
        catch(error){throw Error(error.message+' '+await audienceJS('(async()=>{const f=document.querySelector(".slide-layer.on .slide-frame"),h=f.contentDocument.querySelector("h1");return JSON.stringify({state:await pd.getState(),html:h.outerHTML,style:f.contentWindow.getComputedStyle(h).cssText,opacity:f.contentWindow.getComputedStyle(h).opacity})})()'));}
        assert.equal((await invoke('getState')).session,null,'Preview must not start a live presentation');
        await editJS('document.querySelector("#save").click();void 0;');
        await until(()=>editJS('editor.call("load",1).then(s=>!s.dirty)'),'Editor save failed');
        assert.match(fs.readFileSync(path.join(folder,'slides/01.html'),'utf8'),/修改后的标题/);
        assert.equal(JSON.parse(fs.readFileSync(path.join(folder,'deck.json'),'utf8')).slides[0].notes,'草稿演讲备注');
        assert.ok(fs.readdirSync(path.join(folder,'.presenterdeck-backups')).length);
        assert.equal(await editJS('document.querySelector("#packSingle").disabled'),false,'Folder editing must offer single HTML export');
        assert.equal((await invoke('getState')).session,null,'Export must not start a live presentation');
        const exported=path.join(path.dirname(folder),path.basename(folder)+'-single.html');
        const packed=await editJS('editor.call("packSingle",1,'+JSON.stringify(exported)+')');
        assert.equal(packed.single,false);assert.equal(packed.pack.output,exported);assert.equal(packed.pack.pages,3);assert.deepEqual(packed.pack.missing,[]);
        assert.match(require('../pack/container').readSingle(exported).bundle.files['slides/01.html'].data,/修改后的标题/);
        fs.rmSync(exported,{force:true});
        const image=await editWin.webContents.capturePage();fs.writeFileSync(path.join(mediaDir,'selftest-editor.png'),image.toPNG());
        editWin.close();editWin=null;
        await invoke('openDeck',folder);
        await until(()=>content('document.querySelector(".slide-layer.on .slide-frame").contentDocument?.querySelector("h1")?.textContent === "修改后的标题"'),'Saved HTML did not open in live player');
        await invoke('next');
        await until(()=>content('document.querySelector(".slide-layer.on .slide-frame").contentDocument?.querySelector("h1")?.classList.contains("pd-on")'),'Saved motion runtime missing from live player');
        assert.equal((await invoke('getState')).session.deck.slides[0].notes,'草稿演讲备注');
        await invoke('stop');
      } finally {if(editWin&&!editWin.isDestroyed())editWin.destroy();fs.rmSync(folder,{recursive:true,force:true});}
    });
    await check('Renderer errors', async () => assert.deepEqual(errors, []));
  } catch {} finally {
    try { await invoke('stop'); await invoke('setSettings',originalSettings); } catch {}
  }
  const report={at:new Date().toISOString(),ok:steps.length === 13 && steps.every(s=>s.ok),steps,limitations:['No display topology changes or Office activation performed.','PDF transport/navigation checked; embedded PDF rendering requires visual confirmation.']};
  fs.writeFileSync(path.join(mediaDir,'selftest-report.json'),JSON.stringify(report,null,2));
  return report;
}
module.exports = { runSelfTest };
