// A program's `path` is the kind of the system it runs on, the same object however it is asked for.
const path = require('path'), own = process.platform === 'win32' ? path.win32 : path.posix, out = [];
out.push(path === own, path === require('node:path'), require('path/win32') === path.win32, require('path/posix') === path.posix, path.win32.win32 === path.win32, path.posix.win32 === path.win32);
out.push(path.sep === (process.platform === 'win32' ? '\\' : '/'), path.join('a', 'b') === 'a' + path.sep + 'b', path.join('a/b', '../c') === ['a', 'c'].join(path.sep), path.delimiter === (process.platform === 'win32' ? ';' : ':'));
out.push(path.isAbsolute(process.cwd()), path.resolve('.') === path.normalize(process.cwd()), path.isAbsolute(__filename), path.basename(__filename), path.basename(path.dirname(__filename)), path.relative(path.dirname(__filename), __filename));
import('path').then((m) => { console.log(...out, m.default === path, m.sep === path.sep); });
