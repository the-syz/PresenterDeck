'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

const DEFAULTS = {
  // display assignment: -1 = auto
  audienceDisplay: -1,
  presenterDisplay: -1,
  presenterOnSingleScreen: false,
  interactMirrorOnly: false,   // 交互时只在观众屏执行（演讲者预览不跟着变）
  pptEngine: 'auto', // auto | powerpoint | wps
  language: 'zh', // ui language: zh | en
  pptLive: false,       // PPT 真放映（实验）：需要拉起 PowerPoint，启动很慢，默认关闭
  mirrorPolicy: 'ask', // ask | switch | stay
  restoreDisplayMode: true,
  inkColor: '#ff3b30',
  inkWidth: 4,
  notesFontSize: 20,
  lastSourceKind: '',  // '', 'ppt' or 'html' - only the last used source is restored
  lastDeckFolder: '',
  lastPptFile: '',
};

let cache = null;
let filePath = null;

function load() {
  if (cache) return cache;
  filePath = path.join(app.getPath('userData'), 'settings.json');
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    cache = { ...DEFAULTS, ...raw };
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache;
}

function get(key) {
  const s = load();
  return key ? s[key] : s;
}

function save(patch) {
  cache = { ...load(), ...patch };
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(cache, null, 2), 'utf8');
  } catch (e) {
    console.error('settings save failed', e);
  }
  return cache;
}

module.exports = { load, get, save, DEFAULTS };
