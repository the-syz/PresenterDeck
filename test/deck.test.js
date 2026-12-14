'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadDeck, loadPdfDeck, DeckServer } = require('../src/main/deck');
const { listenLocal } = require('../src/main/local-server');
const { actionForKey } = require('../src/shared/commands');
const root = path.join(__dirname, '..');
test('local player ports stay in Chromium-safe dynamic range', async () => {
  const server = require('node:http').createServer((_request, response) => response.end('ok'));
  try {
    const port = await listenLocal(server);
    assert.ok(port >= 49152 && port <= 65535);
    assert.equal(await (await fetch('http://127.0.0.1:' + port)).text(), 'ok');
  } finally { await new Promise(resolve => server.close(resolve)); }
});
test('bundled HTML decks load and expose their assets', async () => {
  for (const [name,total] of [['minimal-3p',3],['product-launch',12],['motion-lab',7]]) {
    const deck=loadDeck(path.join(root,'examples',name)); assert.equal(deck.slides.length,total);
    const server=new DeckServer({rendererDir:path.join(root,'src/renderer')});
    try { const base=await server.start(deck); assert.ok(server.port >= 49152);
      for (const url of [server.slideUrl(1),base+'/__pdeck/presenter/index.html',base+'/__pdeck/shared/interaction.js',base+'/__pdeck/shared/deck-kit.js']) assert.equal((await fetch(url)).status,200);
      assert.equal((await fetch(base+'/%E0%A4%A')).status,403);
      assert.equal((await fetch(base+'/%2e%2e%2fpackage.json')).status,403);
    } finally {server.stop()}
  }
});
test('missing and incomplete deck formats fail explicitly', () => {
  assert.throws(()=>loadDeck(path.join(root,'test/broken-deck')));
  assert.throws(()=>loadDeck(path.join(root,'src/renderer/audience')),/deck.json/);
});
test('legacy reveal.js folders remain recognized', t => {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'presenterdeck-reveal-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  fs.writeFileSync(path.join(folder,'index.html'),'<main class="reveal"><section>Slide</section></main>');
  const deck=loadDeck(folder);assert.equal(deck.mode,'reveal');assert.equal(deck.title,path.basename(folder));
});
test('PDF compatibility deck serves the PDF and numbered page wrapper', async () => {
  const deck=loadPdfDeck(path.join(__dirname,'fixtures/sample.pdf')); assert.ok(deck.slides.length>=3);
  const server=new DeckServer({rendererDir:path.join(root,'src/renderer')});
  try {const base=await server.start(deck);const response=await fetch(base+'/__pdeck/pdfdata');assert.equal(response.headers.get('content-type'),'application/pdf');assert.match(await (await fetch(server.slideUrl(2))).text(),/#page=2/)} finally {server.stop()}
});
test('navigation shortcuts have one mapping and preserve modifiers', () => {
  const key=key=>actionForKey({type:'keyDown',key});assert.equal(key('ArrowRight'),'next');assert.equal(key('P'),'prev');assert.equal(key('e'),'ink');
  assert.equal(actionForKey({type:'keyDown',key:'ArrowRight',control:true}),null);
  assert.equal(actionForKey({type:'keyUp',key:'ArrowRight'}),null);
});
