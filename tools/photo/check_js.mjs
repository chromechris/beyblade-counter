// Runs the shipped matcher (web/matcher) in Node on raw RGBA files written by parity.py and prints the answers + timing.
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/matcher/'), m = createRequire(import.meta.url)(web + 'matcher.js');
if (process.argv[2] === '--plain') { WebAssembly.validate = () => false; process.argv.splice(2, 1); }
await m.load(async f => { const b = fs.readFileSync(web + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); });
const list = JSON.parse(fs.readFileSync(process.argv[2])), out = [];
for (const { file, width, height } of list) { const img = { data: new Uint8ClampedArray(fs.readFileSync(file)), width, height }, t = performance.now(), r = m.identify(img); out.push({ ...r, ms: Math.round(performance.now() - t) }); }
console.log(JSON.stringify(out));
