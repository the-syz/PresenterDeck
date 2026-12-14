'use strict';
const fs = require('node:fs');
const path = require('node:path');
function defaultMediaDir() {
  const { app } = require('electron');
  const dir = path.join(app.getPath('userData'), 'media');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
module.exports = { defaultMediaDir };
