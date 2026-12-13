'use strict';
/**
 * Pure layout rules for chooses which display shows the audience and which shows the presenter.
 * Kept free of Electron/agent dependencies so it can be tested without hardware.
 *
 * Input:
 *   screens  [{ id, x, y, width, height, primary }]  from Electron's screen module (DIP coordinates)
 *   monitors { monitorCount, screenCount, mirrored } from the PowerShell agent (WMI EDID count)
 *   settings { audienceDisplay, presenterDisplay, presenterOnSingleScreen }
 *
 * Output:
 *   { mode: 'none'|'extend'|'clone'|'single', audienceId, presenterId, singleScreen, reason }
 */

function byId(list, id) {
  return list.find((d) => d.id === id) || null;
}

function computeLayout({ screens = [], monitors = {}, settings = {} } = {}) {
  const s = settings || {};
  const set = (pick) => (pick == null ? null : pick);

  if (!screens.length) {
    return { mode: 'none', audienceId: null, presenterId: null, singleScreen: true, reason: 'no displays' };
  }

  const mirrored = !!(monitors && monitors.mirrored);
  const connected = (monitors && (monitors.connectedCount || monitors.monitorCount)) || screens.length;
  if (screens.length === 1 || mirrored) {
    const only = screens[0];
    // 三种 Windows 投影模式都只有一个桌面：复制 / 仅电脑屏幕 / 仅第二屏幕
    const mode = mirrored ? 'clone' : 'single';
    return {
      mode,
      audienceId: only.id,
      presenterId: s.presenterOnSingleScreen ? only.id : null,
      singleScreen: true,
      secondDisplayConnected: connected >= 2,
      reason: mirrored ? 'clone' : (connected >= 2 ? 'single-source with second display attached' : 'only one display'),
    };
  }

  const primary = screens.find((d) => d.primary) || screens[0];

  // audience: explicit choice if it still exists, else the first display that is not primary
  let audience = byId(screens, s.audienceDisplay);
  let audienceReason = 'saved choice';
  if (!audience) {
    audience = screens.find((d) => d.id !== primary.id) || primary;
    audienceReason = audience.id === primary.id ? 'only primary' : 'auto: non-primary';
  }

  // presenter: explicit choice if it still exists and is not the audience display
  let presenter = byId(screens, s.presenterDisplay);
  let presenterReason = 'saved choice';
  if (!presenter || presenter.id === audience.id) {
    presenter = screens.find((d) => d.id !== audience.id) || null;
    presenterReason = presenter ? 'auto: remaining display' : 'none left';
  }

  return {
    mode: 'extend',
    audienceId: set(audience.id),
    presenterId: set(presenter ? presenter.id : null),
    singleScreen: false,
    reason: audienceReason + ' / ' + presenterReason,
  };
}

/** Swap which display shows what (persisted by the caller into settings). */
function swappedSettings(layout, settings = {}) {
  if (!layout || layout.singleScreen || layout.presenterId == null) return null;
  return { audienceDisplay: layout.presenterId, presenterDisplay: layout.audienceId, previous: settings };
}

module.exports = { computeLayout, swappedSettings };
