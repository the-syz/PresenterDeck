console.log('type=', process.type);
console.log('electronVersion=', process.versions.electron);
const e = require('electron');
console.log('typeof require(electron)=', typeof e, e && typeof e === 'object' ? Object.keys(e).slice(0,5).join(',') : e);
console.log('resolve=', require.resolve('electron'));
