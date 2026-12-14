# ezjww（同梱）

Jw_cad の JWW 読み書きライブラリ [ezjww](https://github.com/monozukuri-ai/ezjww)（MIT ライセンス、LICENSE 参照）を
ブラウザ向け（`wasm-bindgen --target web`）にビルドしたものです。npm 版は Node.js 向けのみのため同梱しています。

- 元のコミット: 83c83df6f3f29f32a761d676bd4007f93465ba67（v0.7.15）
- 作り方:
  ```
  cargo build -p ezjww-wasm --target wasm32-unknown-unknown --release
  wasm-bindgen --target web --out-dir <ここ> --out-name ezjww target/wasm32-unknown-unknown/release/ezjww_wasm.wasm
  ```
