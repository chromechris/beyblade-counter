// The two loops that do nearly all the work of the photo matcher. Pictures are stored pixel by pixel (H, W, C).
// Built by build_engine.py into web/matcher/engine-simd.wasm and engine.wasm (same code, for phones without SIMD).
#![no_std]
#![no_main]
const L: usize = 8;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { loop {} }

#[inline(always)]
fn clip(v: f32, relu6: bool) -> f32 { if relu6 { let v = if v > 0.0 { v } else { 0.0 }; if v < 6.0 { v } else { 6.0 } } else { v } }

/// 1x1 convolution. Weights are packed [output block of 8][input][8]; bias is padded to a multiple of 8.
#[no_mangle]
pub unsafe extern "C" fn pointwise(x: *const f32, pixels: usize, ci: usize, w: *const f32, b: *const f32, co: usize, y: *mut f32, relu6: bool) {
    let mut p = 0;
    while p < pixels {
        let n = if pixels - p >= 3 { 3 } else { 1 };
        let mut o = 0;
        while o < co {
            let (wb, bb) = (w.add(o * ci), &*(b.add(o) as *const [f32; L]));
            let m = if co - o < L { co - o } else { L };
            if n == 3 {
                let (x0, x1, x2) = (x.add(p * ci), x.add((p + 1) * ci), x.add((p + 2) * ci));
                let (mut a0, mut a1, mut a2) = (*bb, *bb, *bb);
                for i in 0..ci {
                    let k = &*(wb.add(i * L) as *const [f32; L]);
                    let (v0, v1, v2) = (*x0.add(i), *x1.add(i), *x2.add(i));
                    for j in 0..L { a0[j] += v0 * k[j]; }
                    for j in 0..L { a1[j] += v1 * k[j]; }
                    for j in 0..L { a2[j] += v2 * k[j]; }
                }
                for (q, a) in [a0, a1, a2].iter().enumerate() { let t = y.add((p + q) * co + o); for j in 0..m { *t.add(j) = clip(a[j], relu6); } }
            } else {
                let x0 = x.add(p * ci);
                let mut a0 = *bb;
                for i in 0..ci { let k = &*(wb.add(i * L) as *const [f32; L]); let v = *x0.add(i); for j in 0..L { a0[j] += v * k[j]; } }
                let t = y.add(p * co + o);
                for j in 0..m { *t.add(j) = clip(a0[j], relu6); }
            }
            o += L;
        }
        p += n;
    }
}

/// 3x3 depthwise convolution, padding 1, always followed by relu6. Weights [9][c].
#[no_mangle]
pub unsafe extern "C" fn depthwise(x: *const f32, h: usize, w: usize, c: usize, stride: usize, k: *const f32, b: *const f32, y: *mut f32) {
    let (oh, ow) = ((h + stride - 1) / stride, (w + stride - 1) / stride);
    for oy in 0..oh { for ox in 0..ow {
        let t = y.add((oy * ow + ox) * c);
        for j in 0..c { *t.add(j) = *b.add(j); }
        for q in 0..9 {
            let (sy, sx) = ((oy * stride + q / 3) as isize - 1, (ox * stride + q % 3) as isize - 1);
            if sy < 0 || sx < 0 || sy >= h as isize || sx >= w as isize { continue; }
            let (s, kq) = (x.add((sy as usize * w + sx as usize) * c), k.add(q * c));
            let mut j = 0;
            while j + L <= c {
                let (a, s8, k8) = (&mut *(t.add(j) as *mut [f32; L]), &*(s.add(j) as *const [f32; L]), &*(kq.add(j) as *const [f32; L]));
                for i in 0..L { a[i] += s8[i] * k8[i]; }
                j += L;
            }
            while j < c { *t.add(j) += *s.add(j) * *kq.add(j); j += 1; }
        }
        for j in 0..c { *t.add(j) = clip(*t.add(j), true); }
    } }
}
