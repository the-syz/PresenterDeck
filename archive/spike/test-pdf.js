const path = require('node:path');
const { loadPdfDeck, DeckServer } = require('../src/main/deck');
(async () => {
  const file = path.join(__dirname, '..', 'test', 'sample.pdf');
  const deck = loadPdfDeck(file);
  console.log('mode', deck.mode, 'pages', deck.slides.length, 'title', deck.title);
  const srv = new DeckServer({ rendererDir: path.join(__dirname, '..', 'src', 'renderer') });
  const base = await srv.start(deck);
  console.log('base', base);
  console.log('slideUrl3', srv.slideUrl(3));
  const page = await (await fetch(base + '/__pdeck/pdfpage?page=3')).text();
  console.log('pageHtmlOk', page.includes('#page=3'));
  const pdf = await fetch(base + '/__pdeck/pdfdata');
  const buf = Buffer.from(await pdf.arrayBuffer());
  console.log('pdfStatus', pdf.status, 'type', pdf.headers.get('content-type'), 'bytes', buf.length, 'magic', buf.slice(0, 5).toString());
  const dj = await (await fetch(base + '/__pdeck/deck.json')).json();
  console.log('deckJson', dj.mode, dj.slides.length);
  srv.stop();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
