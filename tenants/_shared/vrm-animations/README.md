# Shared VRM animations (CC0)

テナント横断の VRM 用 VRMA（idle / walk / run / jump）。VRM カタログアバターは registry で `animationSource: "shared-vrma-v1"` のときここを参照します。

## 配置するファイル

- `idle.vrma`
- `walk.vrma`
- `run.vrma`
- `jump.vrma`

## 出典（配置済みクリップ）

| ファイル | 元データ（CC0 Quaternius / UAL） | 取得 |
|----------|----------------------------------|------|
| `idle.vrma` | `Idle_Loop.vrma` | [Sanami/open-vrma](https://huggingface.co/datasets/Sanami/open-vrma) `quaternius/ual1/` |
| `walk.vrma` | `Walk_Loop.vrma` | 同上 |
| `run.vrma` | `Sprint_Loop.vrma` | 同上（走行用） |
| `jump.vrma` | `Jump_Loop.vrma` | 同上 |

作者: **Quaternius** — CC0（クレジット歓迎）。再配布条件はデータセット `LICENSE` を参照。

## クライアント

`public/js/tenant-vrm-avatar-loader.js` は `/shared/vrm-animations/*.vrma` を読み込みます（`server.js` の静的配信。テナント配下の `/tenants/_shared` ミラーも可）。