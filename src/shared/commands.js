'use strict';
function actionForKey(input) {
  if (input.control || input.alt || input.meta || input.type !== 'keyDown') return null;
  const key = String(input.key || '').toLowerCase();
  if (['arrowright','arrowdown','pagedown',' ','enter','n'].includes(key)) return 'next';
  if (['arrowleft','arrowup','pageup','backspace','p'].includes(key)) return 'prev';
  return ({ b:'black', w:'white', escape:'stop', f5:'refresh', e:'ink', l:'laser', c:'clear' })[key] || null;
}
module.exports = { actionForKey };
