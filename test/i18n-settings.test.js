'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const renderer = path.join(__dirname, '..', 'src', 'renderer');
const read = (rel) => fs.readFileSync(path.join(renderer, rel), 'utf8');
const count = (text, pattern) => (text.match(pattern) || []).length;

test('console exposes one gear settings button and a single language switch inside Settings', () => {
  const html = read('console/index.html');
  assert.equal(count(html, /<link\b[^>]*href="\.\.\/shared\/i18n\.css"[^>]*>/g), 1);
  assert.equal(count(html, /<script\b[^>]*src="\.\.\/shared\/i18n\.js"[^>]*>/g), 1);
  assert.equal(count(html, /class="[^"]*\blang-switch\b[^"]*"/g), 1);

  const button = html.match(/<button\b[^>]*id="settingsBtn"[^>]*>[\s\S]*?<\/button>/);
  assert.ok(button, 'settings button must exist');
  assert.match(button[0], /class="[^"]*\bgear-btn\b/);
  assert.match(button[0], /type="button"/);
  assert.match(button[0], /aria-label="设置"/);
  assert.match(button[0], /title="设置"/);
  assert.match(button[0], /aria-controls="settingsPanel"/);
  assert.match(button[0], /aria-expanded="false"/);
  assert.match(button[0], /<svg\b[\s\S]*<\/svg>\s*<\/button>$/);
  assert.equal(button[0].replace(/<svg\b[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim(), '');

  const panelStart = html.indexOf('<aside class="settings" id="settingsPanel"');
  const panelEnd = html.indexOf('</aside>', panelStart);
  const switchAt = html.indexOf('<div class="lang-switch"');
  assert.ok(panelStart >= 0 && panelEnd > panelStart && switchAt > panelStart && switchAt < panelEnd);
  assert.ok(html.lastIndexOf('<div class="field language-setting">', switchAt) > panelStart);
  assert.match(html.slice(switchAt, panelEnd), /data-lang="zh"[\s\S]*data-lang="en"/);
});

for (const name of ['presenter', 'editor']) {
  test(`${name} puts its only language switch inside the gear settings popover`, () => {
    const html = read(`${name}/index.html`);
    assert.equal(count(html, /class="[^"]*\blang-switch\b[^"]*"/g), 1);
    assert.equal(count(html, /id="pdGearSettings"/g), 1);
    const gear = html.match(/<details class="pd-gear-settings" id="pdGearSettings">([\s\S]*?)<\/details>/);
    assert.ok(gear, 'gear settings details must exist');
    assert.ok(html.indexOf(gear[0]) > html.indexOf('<header>'));
    assert.ok(html.indexOf(gear[0]) < html.indexOf('</header>'));

    const summary = gear[1].match(/<summary class="gear-btn"([^>]*)>([\s\S]*?)<\/summary>/);
    assert.ok(summary, 'gear must use a native details summary');
    assert.match(summary[1], /aria-label="设置"/);
    assert.match(summary[1], /title="设置"/);
    assert.match(summary[2], /^<svg\b[\s\S]*<\/svg>$/);
    assert.equal(summary[2].replace(/<svg\b[\s\S]*?<\/svg>/g, '').trim(), '');

    const panel = gear[1].match(/<div class="pd-gear-panel">([\s\S]*?)<\/div>\s*$/);
    assert.ok(panel, 'gear popover must exist');
    assert.match(panel[1], /class="pd-gear-title">设置</);
    assert.match(panel[1], /class="pd-gear-label">界面语言</);
    assert.equal(count(panel[1], /class="lang-switch"/g), 1);
    assert.match(panel[1], /data-lang="zh"[\s\S]*data-lang="en"/);
  });
}

test('gear popover styling and outside-click / Escape dismissal are shared', () => {
  const css = read('shared/i18n.css');
  assert.match(css, /\.gear-btn\s*\{[^}]*width:\s*34px;[^}]*height:\s*34px;/);
  assert.match(css, /\.gear-btn::-webkit-details-marker\s*\{\s*display:\s*none;/);
  assert.match(css, /\.pd-gear-settings:not\(\[open\]\) \.pd-gear-panel\s*\{\s*display:\s*none;/);
  assert.match(css, /\.pd-gear-panel\s*\{[^}]*position:\s*absolute;[^}]*right:\s*0;/);
  assert.match(css, /\.settings \.language-setting\s*\{/);

  const js = read('shared/i18n.js');
  assert.match(js, /const closeGearSettings = \(\) => \{[\s\S]*?\.pd-gear-settings\[open\][\s\S]*?removeAttribute\('open'\)/);
  assert.match(js, /document\.addEventListener\('keydown', \(e\) => \{ if \(e\.key === 'Escape'\) closeGearSettings\(\); \}\)/);
  assert.match(js, /document\.addEventListener\('click', \(e\) => \{[\s\S]*?closest\('\.pd-gear-settings'\)[\s\S]*?if \(item !== current\) item\.removeAttribute\('open'\)/);
});
