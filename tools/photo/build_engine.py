"""Compile engine/engine.rs to WebAssembly with the installed Rust.  python tools/photo/build_engine.py

Works without `rustup target add`: the wasm core library is built from the rust-src component once.
"""
import os, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]; OUT = ROOT / "web" / "matcher"; TMP = ROOT / "tools" / "photo_data" / "rust"
run = lambda *a: subprocess.run([str(x) for x in a], check=True, env={**os.environ, "RUSTC_BOOTSTRAP": "1"})
sysroot = Path(subprocess.check_output(["rustc", "--print", "sysroot"], text=True).strip()); lib = sysroot / "lib/rustlib/src/rust/library"
OUT.mkdir(exist_ok=True); TARGET = ["--target", "wasm32-unknown-unknown", "--edition", "2021", "-Copt-level=3", "-Cpanic=abort"]
for name, feat in (("engine-simd", "+simd128"), ("engine", "-simd128")):
    d = TMP / name; d.mkdir(parents=True, exist_ok=True); f = f"-Ctarget-feature={feat},-reference-types,-multivalue"
    if not (d / "libcore.rlib").exists():
        run("rustc", *TARGET[:3], "2024", *TARGET[4:], f, "--crate-type", "rlib", "--crate-name", "core", "--cap-lints", "allow", "--out-dir", d, lib / "core/src/lib.rs")
        run("rustc", *TARGET[:3], "2024", *TARGET[4:], f, "--crate-type", "rlib", "--crate-name", "compiler_builtins", "--cap-lints", "allow", "--cfg", 'feature="compiler-builtins"', "--cfg", 'feature="mem"',
            "--extern", f"core={d / 'libcore.rlib'}", "--out-dir", d, lib / "compiler-builtins/compiler-builtins/src/lib.rs")
    run("rustc", *TARGET, f, "-Cstrip=symbols", "-Clink-arg=--export=__heap_base", "--crate-type", "bin", "-L", d, "--extern", f"core={d / 'libcore.rlib'}", "-o", OUT / f"{name}.wasm", ROOT / "tools/photo/engine/engine.rs")
    print(name, (OUT / f"{name}.wasm").stat().st_size, "bytes")
