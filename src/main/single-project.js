'use strict';
/**
 * Makes a PresenterDeck single .html the primary editable project.
 *
 * Canonical source : the user's single .html (never a sidecar folder).
 * Working cache    : <userData>/single-projects/<key>/work — materialized from
 *                    the payload for the existing DeckServer / EditorModel.
 * Write direction  : work cache -> pack -> atomic replace of the single .html.
 * External edits   : watch the single .html -> rematerialize -> hot reload.
 */
const fs = require('node:fs');
const path = require('node:path');
const { readSingle, materialize, sha256 } = require('../pack/container');
const { packDeck } = require('../pack/pack');

function safeReadHash(file) {
  try { return sha256(fs.readFileSync(file)); } catch { return ''; }
}

class SingleStore {
  constructor(rootDir) {
    this.root = path.resolve(rootDir);
    this.projects = new Map();
    fs.mkdirSync(this.root, { recursive: true });
  }

  /** Get or create the managed project for a single .html file. */
  open(file) {
    const abs = path.resolve(String(file || ''));
    const key = sha256(abs.toLowerCase()).slice(0, 24);
    let project = this.projects.get(abs);
    if (project) return project;
    const root = path.join(this.root, key);
    const workDir = path.join(root, 'work');
    const backupDir = path.join(root, 'backups');
    const metaFile = path.join(root, 'project.json');
    project = {
      kind: 'single',
      file: abs,
      key,
      root,
      workDir,
      backupDir,
      lastHash: '',
      setHash: (hash) => {
        project.lastHash = hash;
        try {
          fs.mkdirSync(root, { recursive: true });
          const tmp = metaFile + '.tmp-' + process.pid;
          fs.writeFileSync(tmp, JSON.stringify({ source: abs, hash, updatedAt: Date.now() }, null, 2), 'utf8');
          fs.renameSync(tmp, metaFile);
        } catch { }
      },
      /** Pull an externally modified single file into the work cache. */
      syncFromSingle: () => {
        const snap = readSingle(abs);
        if (snap.htmlHash === project.lastHash) return false;
        materialize(snap.bundle, workDir);
        project.setHash(snap.htmlHash);
        return true;
      },
      /** Save the current work tree back into the same single HTML file. */
      saveToSingle: () => {
        const pack = packDeck(workDir, abs);
        try {
          fs.mkdirSync(backupDir, { recursive: true });
          const stamp = new Date().toISOString().replace(/[:.]/g, '-');
          fs.copyFileSync(abs, path.join(backupDir, stamp + '.html'));
          // keep the 12 newest edits of the single file
          const olds = fs.readdirSync(backupDir).filter((n) => n.endsWith('.html')).sort();
          for (const n of olds.slice(0, Math.max(0, olds.length - 12))) {
            try { fs.unlinkSync(path.join(backupDir, n)); } catch { }
          }
        } catch { }
        project.setHash(safeReadHash(abs));
        return pack;
      },
    };
    this.projects.set(abs, project);
    return project;
  }

  /** Resolve a folder path that belongs to a managed single-file work cache. */
  forWorkDir(folder) {
    const abs = path.resolve(String(folder || ''));
    for (const project of this.projects.values()) if (path.resolve(project.workDir) === abs) return project;
    return null;
  }

  /** Open + sync; returns project with workDir ready. */
  ensure(file) {
    const project = this.open(file);
    project.syncFromSingle();
    return project;
  }
}

module.exports = { SingleStore, safeReadHash };
