// Exceptions that come out of an add-on's own callbacks go to the program's listener.
const x = require(require('path').resolve(process.argv[2]) + '/addon.node');
process.on('uncaughtException', (e) => { console.log('uncaught', e.message); if (e.message === 'in a callback') setTimeout(() => console.log('goes on'), 5); });
x.fail(new Error('fatal')); x.square(3, () => { throw new Error('in a callback'); });
