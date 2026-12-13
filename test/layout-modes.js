'use strict';
/**
 * 显示模式判定自测：node test/layout-modes.js
 * 覆盖 Windows 四种投影模式在“逻辑屏数量 / 物理屏数量”上的差异。
 */
const assert = require('assert');
const { computeLayout, swappedSettings } = require('../src/main/layout.js');

const A = { id: 1, x: 0, y: 0, width: 1280, height: 800, primary: true };
const B = { id: 2, x: 1280, y: 0, width: 1920, height: 1080, primary: false };
const settings = { presenterOnSingleScreen: false };

// 扩展：两个桌面，两块物理屏
let r = computeLayout({ screens: [A, B], monitors: { monitorCount: 2, screenCount: 2, connectedCount: 2 }, settings });
assert.strictEqual(r.mode, 'extend');
assert.strictEqual(r.singleScreen, false);
assert.notStrictEqual(r.audienceId, r.presenterId);
assert.ok(swappedSettings(r, settings), '双屏应能交换');

// 复制（镜像）：一个桌面，两块物理屏都在线
r = computeLayout({ screens: [A], monitors: { monitorCount: 2, screenCount: 1, connectedCount: 2, mirrored: true }, settings });
assert.strictEqual(r.mode, 'clone');
assert.strictEqual(r.singleScreen, true);
assert.strictEqual(r.secondDisplayConnected, true);
assert.strictEqual(r.audienceId, A.id);
assert.strictEqual(swappedSettings(r, settings), null, '单桌面不能交换');

// 仅电脑屏幕：一个桌面，第二块屏在线但没进桌面
r = computeLayout({ screens: [A], monitors: { monitorCount: 1, screenCount: 1, connectedCount: 2 }, settings });
assert.strictEqual(r.mode, 'single');
assert.strictEqual(r.secondDisplayConnected, true, '应提示“另一块屏未扩展”');

// 只有一块屏：不该提示切扩展
r = computeLayout({ screens: [A], monitors: { monitorCount: 1, screenCount: 1, connectedCount: 1 }, settings });
assert.strictEqual(r.mode, 'single');
assert.strictEqual(r.secondDisplayConnected, false);

// 单屏模式下的演讲者窗口开关
r = computeLayout({ screens: [A], monitors: { connectedCount: 1 }, settings: { presenterOnSingleScreen: true } });
assert.strictEqual(r.presenterId, A.id, '勾选后单屏也要有演讲者窗口');

// 没有显示器
r = computeLayout({ screens: [], monitors: {}, settings });
assert.strictEqual(r.mode, 'none');

console.log('layout modes ok');
