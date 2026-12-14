'use strict';
const crypto = require('node:crypto');

// Serve player windows in the dynamic port range, above Chromium's blocked ports.
const LOCAL_PORT_MIN = 49152;
const LOCAL_PORT_SPAN = 16384;

function listenLocal(server, host = '127.0.0.1', attempts = 32) {
  return new Promise((resolve, reject) => {
    let remaining = attempts;
    const tryListen = () => {
      if (remaining-- <= 0) { reject(new Error('Could not allocate a local server port')); return; }
      const port = LOCAL_PORT_MIN + crypto.randomInt(LOCAL_PORT_SPAN);
      const onListening = () => {
        server.removeListener('error', onError);
        resolve(server.address().port);
      };
      const onError = error => {
        server.removeListener('listening', onListening);
        if (error.code === 'EADDRINUSE' || error.code === 'EACCES') tryListen();
        else reject(error);
      };
      server.once('listening', onListening);
      server.once('error', onError);
      server.listen(port, host);
    };
    tryListen();
  });
}

module.exports = { listenLocal, LOCAL_PORT_MIN };
