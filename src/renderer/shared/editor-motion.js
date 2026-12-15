/* Opt-in effects only: ordinary/custom animated elements are left untouched. */
(() => {
  const style = document.createElement('style');
  style.textContent = `
 [data-pd-effect]:not([data-pd-effect="none"])[data-step]:not(.pd-on){opacity:0!important;transition:none!important}
 [data-pd-effect]:not([data-pd-effect="none"]).pd-on{animation-duration:var(--pd-duration,.4s)!important;animation-delay:var(--pd-delay,0s)!important;animation-fill-mode:both!important;animation-timing-function:ease-out!important}
 [data-pd-effect="fade"].pd-on{animation-name:pdEditFade!important}
 [data-pd-effect="left"].pd-on{animation-name:pdEditLeft!important}
 [data-pd-effect="up"].pd-on{animation-name:pdEditUp!important}
 [data-pd-effect="zoom"].pd-on{animation-name:pdEditZoom!important}
 @keyframes pdEditFade{from{opacity:0}to{opacity:1}}
 @keyframes pdEditLeft{from{opacity:0;translate:-40px 0}to{opacity:1;translate:0 0}}
 @keyframes pdEditUp{from{opacity:0;translate:0 35px}to{opacity:1;translate:0 0}}
 @keyframes pdEditZoom{from{opacity:0;scale:.85}to{opacity:1;scale:1}}`;
  document.head.append(style);
  document.querySelectorAll('[data-pd-effect]').forEach((el) => {
    el.style.setProperty(
      '--pd-duration',
      (Number(el.dataset.pdDuration) || 0) + 's'
    );
    el.style.setProperty('--pd-delay', (Number(el.dataset.pdDelay) || 0) + 's');
  });
  function apply(step) {
    document
      .querySelectorAll('[data-pd-effect][data-step]')
      .forEach((el) =>
        el.classList.toggle('pd-on', step >= Number(el.dataset.step))
      );
  }
  window.addEventListener('message', (e) => {
    if (e.source === parent && e.data?.type === 'pd:step')
      apply(e.data.step || 0);
  });
  apply(0);
})();
