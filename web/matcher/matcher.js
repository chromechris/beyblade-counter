/* Photo matcher: names the blade in a photo, on this device. Runs in a web worker; the photo never leaves it.
 * One small neural network (model.bin, trained by tools/photo/train.py) is used twice: on the whole photo to find
 * the Beyblade, then on a tight crop, turned four ways, to name its blade. engine*.wasm holds the two inner loops. */
'use strict';
(() => {
  const MEAN = [.485, .456, .406], STD = [.229, .224, .225];
  const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
  let net = null, loading = null;

  async function load(read) {
    const [code, file] = await Promise.all([read(WebAssembly.validate(SIMD) ? 'engine-simd.wasm' : 'engine.wasm'), read('model.bin')]);
    const { instance } = await WebAssembly.instantiate(code, {});
    const ex = instance.exports, mem = ex.memory;
    const len = new DataView(file).getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 8, len))), base = 8 + len;
    let top = (ex.__heap_base.value + 63) & ~63;
    const alloc = n => { const p = top; top = (top + n * 4 + 63) & ~63; const need = Math.ceil((top - mem.buffer.byteLength) / 65536); if (need > 0) mem.grow(need); return p; };
    const S = head.size;
    let h = S, w = S, c = 3, most = S * S * 3;
    for (const [i, o] of head.ops.entries()) {
      if (!o.co) continue;
      const n = o.co * o.ci, q = new Int8Array(file, base + o.at, n), f = base + o.at + ((n + 3) & ~3);
      const scale = new Float32Array(file.slice(f, f + o.co * 4)), bias = new Float32Array(file.slice(f + o.co * 4, f + o.co * 8));
      const blocks = Math.ceil(o.co / 8);
      o.w = alloc(o.op === 'dw' ? 9 * o.co : blocks * 8 * o.ci); o.b = alloc(blocks * 8);
      const W = new Float32Array(mem.buffer, o.w), B = new Float32Array(mem.buffer, o.b, blocks * 8);
      B.set(bias);
      for (let a = 0; a < o.co; a++) for (let b = 0; b < o.ci; b++) {
        W[o.op === 'dw' ? b * o.co + a : (a >> 3) * 8 * o.ci + b * 8 + (a & 7)] = q[a * o.ci + b] * scale[a];
      }
      if (i < head.body) {                      // how big the largest picture in between gets
        if (o.op === 'stem') { h = w = S / 2; most = Math.max(most, h * w * 27); }
        if (o.op === 'dw') { h = Math.ceil(h / o.stride); w = Math.ceil(w / o.stride); }
        c = o.co; most = Math.max(most, h * w * c * 4 / (o.op === 'pw' && o.act ? 1 : 4), h * w * c);
      }
    }
    head.buf = [alloc(most), alloc(most)]; head.keep = alloc(most);
    net = { ...head, ex, mem, G: S / 32 };
  }

  /* pixels in, either the 7x7 "where is it" grid or the score of every blade out */
  function run(input, locate) {
    const { ex, ops, body, size: S, keep } = net, F = new Float32Array(net.mem.buffer);
    let [x, y] = net.buf, h = S, w = S, c = 3, kept = 0;
    const swap = () => { [x, y] = [y, x]; };
    for (let i = 0; i < body; i++) {
      const o = ops[i];
      if (o.op === 'stem') {                    // 3x3, stride 2: lay the 27 inputs of each output side by side
        const t = x >> 2, H = S / 2; F.fill(0, t, t + H * H * 27);
        for (let oy = 0; oy < H; oy++) for (let ox = 0; ox < H; ox++) for (let ky = 0; ky < 3; ky++) for (let kx = 0; kx < 3; kx++) {
          const sy = oy * 2 + ky - 1, sx = ox * 2 + kx - 1;
          if (sy < 0 || sx < 0 || sy >= S || sx >= S) continue;
          const s = (sy * S + sx) * 3, d = t + (oy * H + ox) * 27 + ky * 3 + kx;
          F[d] = input[s]; F[d + 9] = input[s + 1]; F[d + 18] = input[s + 2];
        }
        h = w = H; ex.pointwise(x, h * w, 27, o.w, o.b, o.co, y, 1); c = o.co; swap();
      } else if (o.op === 'pw') { ex.pointwise(x, h * w, c, o.w, o.b, o.co, y, o.act); c = o.co; swap(); }
      else if (o.op === 'dw') { ex.depthwise(x, h, w, c, o.stride, o.w, o.b, y); h = Math.ceil(h / o.stride); w = Math.ceil(w / o.stride); swap(); }
      else if (o.op === 'save') { kept = h * w * c; F.copyWithin(keep >> 2, x >> 2, (x >> 2) + kept); }
      else for (let a = x >> 2, b = keep >> 2, e = a + kept; a < e; a++, b++) F[a] += F[b];
    }
    const [loc, last, cls] = ops.slice(body);
    if (locate) { ex.pointwise(x, h * w, c, loc.w, loc.b, 4, y, 0); return F.slice(y >> 2, (y >> 2) + h * w * 4); }
    ex.pointwise(x, h * w, c, last.w, last.b, last.co, y, 1);
    const n = last.co, m = x >> 2; F.fill(0, m, m + n);
    for (let p = 0; p < h * w; p++) for (let j = 0, s = (y >> 2) + p * n; j < n; j++) F[m + j] += F[s + j] / (h * w);
    ex.pointwise(x, 1, n, cls.w, cls.b, cls.co, y, 0);
    return F.slice(y >> 2, (y >> 2) + cls.co);
  }

  /* The photo and copies of it at 1/2, 1/4 and 1/8 size, so that a crop never has to average many pixels. */
  function shrink(img) {
    const all = [{ data: img.data, W: img.width, H: img.height }];
    while (all.length < 4) {
      const { data: s, W: sw, H: sh } = all[all.length - 1], W = sw >> 1, H = sh >> 1, d = new Uint8ClampedArray(W * H * 4);
      if (Math.min(W, H) < 32) break;
      for (let y = 0, o = 0; y < H; y++) for (let x = 0, p = y * 2 * sw * 4; x < W; x++, o += 4, p += 8) {
        const q = p + sw * 4;
        for (let k = 0; k < 3; k++) d[o + k] = (s[p + k] + s[p + 4 + k] + s[q + k] + s[q + 4 + k]) / 4;
      }
      all.push({ data: d, W, H });
    }
    return all;
  }

  /* Cut a square out of the photo. Places are -1..1 on the photo padded to a square, r is half the side. */
  function cut(img, cx, cy, r, angle) {
    const S = net.size, { W: w0, H: h0 } = img[0], side = Math.max(w0, h0), out = new Float32Array(S * S * 3);
    const full = r * side / S, level = Math.min(img.length - 1, Math.max(0, Math.floor(Math.log2(full)))), z = 2 ** -level, { data, W, H } = img[level];
    const step = full * z, n = Math.min(4, Math.max(1, Math.ceil(step))), co = Math.cos(angle) * step, si = Math.sin(angle) * step;
    const X0 = ((cx + 1) / 2 * side - Math.floor((side - w0) / 2)) * z - .5, Y0 = ((cy + 1) / 2 * side - Math.floor((side - h0) / 2)) * z - .5;
    const nn = n * n;
    for (let v = 0, o = 0; v < S; v++) for (let u = 0; u < S; u++, o += 3) {
      let a = 0, b = 0, c = 0;
      for (let k = 0; k < nn; k++) {
        const du = u + ((k % n) + .5) / n - S / 2, dv = v + (((k / n) | 0) + .5) / n - S / 2;
        const px = Math.min(W - 1, Math.max(0, X0 + du * co - dv * si)), py = Math.min(H - 1, Math.max(0, Y0 + du * si + dv * co));
        const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, x1 = x0 + 1 < W ? 4 : 0, y1 = y0 + 1 < H ? W * 4 : 0, p = (y0 * W + x0) * 4;
        const w00 = (1 - fx) * (1 - fy), w01 = fx * (1 - fy), w10 = (1 - fx) * fy, w11 = fx * fy;
        a += data[p] * w00 + data[p + x1] * w01 + data[p + y1] * w10 + data[p + y1 + x1] * w11;
        b += data[p + 1] * w00 + data[p + x1 + 1] * w01 + data[p + y1 + 1] * w10 + data[p + y1 + x1 + 1] * w11;
        c += data[p + 2] * w00 + data[p + x1 + 2] * w01 + data[p + y1 + 2] * w10 + data[p + y1 + x1 + 2] * w11;
      }
      out[o] = (a / nn / 255 - MEAN[0]) / STD[0]; out[o + 1] = (b / nn / 255 - MEAN[1]) / STD[1]; out[o + 2] = (c / nn / 255 - MEAN[2]) / STD[2];
    }
    return out;
  }

  function find(img, cx, cy, r) {
    const g = run(cut(img, cx, cy, r, 0), true), G = net.G;
    let k = 0;
    for (let i = 1; i < G * G; i++) if (g[i * 4] > g[k * 4]) k = i;
    return { p: 1 / (1 + Math.exp(-g[k * 4])), x: cx + r * (((k % G) + .5 + g[k * 4 + 1]) / G * 2 - 1), y: cy + r * ((((k / G) | 0) + .5 + g[k * 4 + 2]) / G * 2 - 1), r: r * Math.exp(g[k * 4 + 3]) };
  }

  /* img: {data (RGBA), width, height}; at: where the person tapped, or nothing to search the whole photo */
  function identify(photo, at) {
    const img = shrink(photo);
    let c = at ? find(img, at.x, at.y, at.r || .4) : find(img, 0, 0, 1);
    const seen = c.p;
    const closer = find(img, c.x, c.y, c.r * 1.6);      // look again, closer, to centre it better
    if (closer.p > .3) c = closer;
    const n = net.blades.length, sum = new Float64Array(n), TURNS = 4;
    for (let t = 0; t < TURNS; t++) {
      const s = run(cut(img, c.x, c.y, c.r * 1.12, t * 2 * Math.PI / TURNS), false), m = Math.max(...s);
      let z = 0; for (const v of s) z += Math.exp(v - m);
      for (let i = 0; i < n; i++) sum[i] += Math.exp(s[i] - m) / z / TURNS;
    }
    const top = [...sum.keys()].sort((a, b) => sum[b] - sum[a]).slice(0, 8).map(i => ({ blade: net.blades[i], p: sum[i] }));
    return { found: Math.max(seen, closer.p), circle: { x: c.x, y: c.y, r: c.r }, top };
  }

  const api = { load: read => loading ||= load(read).catch(e => { loading = null; throw e; }), identify };
  if (typeof module !== 'undefined') { module.exports = api; return; }
  const read = async f => { const r = await fetch(f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.arrayBuffer(); };
  self.onmessage = async e => {
    const { id, img, at } = e.data;
    try {
      await api.load(read);
      self.postMessage({ id, result: img ? identify(img, at) : null });
    } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
  };
})();
