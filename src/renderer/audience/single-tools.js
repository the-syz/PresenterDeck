'use strict';
(() => {
  const style = document.createElement('style');
  style.textContent = `
    #singleTools {position:fixed;left:12px;bottom:12px;z-index:40;display:flex;gap:5px;padding:8px;
      border:1px solid #ffffff30;border-radius:12px;background:#17202dd9;backdrop-filter:blur(12px);
      opacity:0;pointer-events:none;transition:opacity .18s;font:14px "Microsoft YaHei UI",sans-serif;color:white}
    #singleTools.visible {opacity:1;pointer-events:auto}
    #singleTools button {color:white;background:transparent;border:0;border-radius:7px;padding:10px;cursor:pointer}
    #singleTools button:hover,#singleTools button[aria-pressed="true"] {background:#ffffff30}
    #singleToolsHotspot {position:fixed;left:0;bottom:0;width:100px;height:54px;z-index:35}
    #singleNav {position:fixed;right:18px;bottom:18px;z-index:40;display:flex;align-items:center;gap:6px;padding:8px;
      border:1px solid #ffffff30;border-radius:14px;background:#17202dd9;backdrop-filter:blur(12px);
      box-shadow:0 8px 28px #0007;opacity:0;pointer-events:none;transform:translateY(8px);
      transition:opacity .18s ease,transform .18s ease;font:14px "Microsoft YaHei UI",sans-serif;color:white}
    #singleNav.visible {opacity:1;pointer-events:auto;transform:translateY(0)}
    #singleNav button {display:flex;align-items:center;gap:7px;min-width:104px;justify-content:center;color:white;
      background:#ffffff12;border:1px solid #ffffff22;border-radius:9px;padding:11px 14px;cursor:pointer;font:inherit}
    #singleNav button:hover:not(:disabled) {background:#ffffff2b;border-color:#ffffff45}
    #singleNav button:disabled {opacity:.32;cursor:default}
    #singleNavHotspot {position:fixed;right:0;bottom:0;width:256px;height:88px;z-index:39}
    #singleInk {position:fixed;inset:0;z-index:30;touch-action:none;pointer-events:none}
    #singleLaser {position:fixed;z-index:31;width:12px;height:12px;border-radius:50%;background:#fff1e8;
      box-shadow:0 0 7px 4px #ff3030,0 0 22px 9px #ff303080;pointer-events:none;transform:translate(-50%,-50%)}
    #singleTools[hidden],#singleToolsHotspot[hidden],#singleNav[hidden],#singleNavHotspot[hidden],#singleLaser[hidden],#singleInk[hidden] {display:none}
  `;
  document.head.append(style);
  const toolbar = document.createElement('div');
  toolbar.id = 'singleTools'; toolbar.hidden = true;
  toolbar.setAttribute('role','toolbar'); toolbar.setAttribute('aria-label','单屏放映工具');
  toolbar.innerHTML = '<button data-mode="clear" title="退出工具（右键或 Esc）">↖ 指针</button><button data-mode="ink" title="画笔（E）">✎ 画笔</button><button data-mode="laser" title="激光笔（L）">● 激光笔</button><button data-action="erase" title="清除本页笔迹">清除笔迹</button><button data-action="stop">结束放映</button>';
  const hotspot = document.createElement('div'); hotspot.id='singleToolsHotspot'; hotspot.hidden=true;
  const nav = document.createElement('div'); nav.id='singleNav'; nav.hidden=true;
  nav.setAttribute('role','group'); nav.setAttribute('aria-label','翻页');
  nav.innerHTML = '<button type="button" data-nav="prev" title="上一页（← / PageUp）" aria-label="上一页">◀ 上一页</button><button type="button" data-nav="next" title="下一页（→ / PageDown）" aria-label="下一页">下一页 ▶</button>';
  const navHotspot = document.createElement('div'); navHotspot.id='singleNavHotspot'; navHotspot.hidden=true; navHotspot.setAttribute('aria-hidden','true');
  const canvas = document.createElement('canvas'); canvas.id='singleInk'; canvas.hidden=true;
  const laser = document.createElement('div'); laser.id='singleLaser'; laser.hidden=true;
  document.body.append(canvas,laser,hotspot,toolbar,navHotspot,nav);
  const ctx = canvas.getContext('2d');
  let enabled=false, mode='clear', down=false, last=null, color='#ff3b30', width=4, hideTimer, navHideTimer;
  function erase() { ctx.clearRect(0,0,canvas.width,canvas.height); down=false; last=null; }
  function resize() {
    const snapshot=document.createElement('canvas'); snapshot.width=canvas.width; snapshot.height=canvas.height;
    snapshot.getContext('2d').drawImage(canvas,0,0);
    const dpr=window.devicePixelRatio||1;
    canvas.width=Math.round(innerWidth*dpr); canvas.height=Math.round(innerHeight*dpr);
    canvas.style.width=innerWidth+'px';canvas.style.height=innerHeight+'px';
    ctx.drawImage(snapshot,0,0);ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.lineCap='round';ctx.lineJoin='round';
  }
  function reveal() { clearTimeout(hideTimer); if(enabled) toolbar.classList.add('visible'); }
  function hideLater() { clearTimeout(hideTimer);hideTimer=setTimeout(()=>toolbar.classList.remove('visible'),1800); }
  function revealNav() { clearTimeout(navHideTimer); if(enabled) nav.classList.add('visible'); }
  function hideNavLater() { clearTimeout(navHideTimer); navHideTimer=setTimeout(()=>nav.classList.remove('visible'),1400); }
  function updateNav(s) {
    const current=s && s.session;
    const rawPage=current ? (current.kind==='ppt' ? current.position : current.index) : 1;
    const page=Number.isFinite(Number(rawPage)) ? Number(rawPage) : 1;
    const prev=nav.querySelector('[data-nav="prev"]');
    // 页内步骤尚未走完时，首页也允许“上一页”退回上一步。
    prev.disabled = !current || (Number(page)<=1 && !(current.step>1));
  }
  function setMode(next) {
    mode=next;down=false;last=null;laser.hidden=true;
    canvas.style.pointerEvents=enabled && mode!=='clear'?'auto':'none';
    canvas.style.cursor=mode==='ink'?'crosshair':mode==='laser'?'none':'';
    toolbar.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  }
  toolbar.addEventListener('pointerenter',reveal);toolbar.addEventListener('pointerleave',hideLater);
  hotspot.addEventListener('pointerenter',reveal);hotspot.addEventListener('pointerleave',hideLater);
  navHotspot.addEventListener('pointerenter',revealNav);navHotspot.addEventListener('pointermove',revealNav);navHotspot.addEventListener('pointerleave',hideNavLater);
  nav.addEventListener('pointerenter',revealNav);nav.addEventListener('pointermove',revealNav);nav.addEventListener('pointerleave',hideNavLater);
  toolbar.addEventListener('click',e=>{
    e.stopPropagation();const button=e.target.closest('button');if(!button)return;
    if(button.dataset.mode) {setMode(button.dataset.mode);pd.overlay(mode);}
    if(button.dataset.action==='erase') erase();
    if(button.dataset.action==='stop') pd.stop();
    hideLater();
  });
  nav.addEventListener('pointerdown',e=>e.stopPropagation());
  nav.addEventListener('click',e=>{
    e.preventDefault();e.stopPropagation();
    const button=e.target.closest('button');if(!button || button.disabled)return;
    if(button.dataset.nav==='prev')pd.prev();else pd.next();
    hideNavLater();
  });
  for(const type of ['click','dblclick','pointerdown','pointerup','contextmenu']) canvas.addEventListener(type,e=>{e.stopPropagation();if(type==='contextmenu'){e.preventDefault();setMode('clear');pd.overlay('clear');reveal();hideLater();}});
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0 || mode!=='ink')return;
    down=true;last={x:e.clientX,y:e.clientY};if(e.isTrusted)canvas.setPointerCapture(e.pointerId);
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(last.x,last.y,width/2,0,Math.PI*2);ctx.fill();
  });
  canvas.addEventListener('pointermove',e=>{
    if(mode==='laser'){laser.hidden=false;laser.style.left=e.clientX+'px';laser.style.top=e.clientY+'px';}
    if(down && mode==='ink'){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(e.clientX,e.clientY);ctx.stroke();last={x:e.clientX,y:e.clientY};}
    if(e.clientX<100 && e.clientY>innerHeight-60){reveal();hideLater();}
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>{down=false;last=null;});
  canvas.addEventListener('pointerleave',()=>{laser.hidden=true;});
  pd.onOverlay(cfg=>{if(!cfg?.local)return;color=cfg.color||color;width=cfg.width||width;setMode(cfg.mode);});
  function state(s) {
    enabled=!!s.layout?.singleScreen && !!s.session;
    toolbar.hidden=hotspot.hidden=canvas.hidden=!enabled;
    nav.hidden=navHotspot.hidden=!enabled;
    if(!enabled){clearTimeout(navHideTimer);nav.classList.remove('visible');}
    updateNav(s);
    if(!enabled)setMode('clear');
  }
  pd.onState(state);pd.getState().then(state);
  pd.onSlide(()=>{erase();laser.hidden=true;});
  window.addEventListener('resize',resize);resize();setMode('clear');
})();
