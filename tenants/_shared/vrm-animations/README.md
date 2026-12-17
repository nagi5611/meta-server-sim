# Shared VRM animations (CC0)

テナント横断の VRM 用 VRMA（idle / walk / run / jump）。VRM カタログアバターは registry で `animationSource: "shared-vrma-v1"` のときここを参照します。

## 配置するファイル

- `idle.vrma`
- `walk.vrma`
- `run.vrma`
- `jump.vrma`

本番・検証環境では、利用する CC0 パックの出典・ライセンス表記をこの README に追記してください。ファイル本体はサイズの都合でリポジトリに含めない場合があります（デプロイ時に同期）。

## クライアント

`public/js/tenant-vrm-avatar-loader.js` は `/shared/vrm-animations/*.vrma` を読み込みます（`server.js` の静的配信。テナント配下の `/tenants/_shared` ミラーも可）。