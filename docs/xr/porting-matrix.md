# VR / WebXR 移植マトリクス（meta-server → meta-server-sim）

**基準（正）:** `nagi5611/meta-server` `main`（調査時 shallow clone）  
**metaverse-simple 兄弟リポ（調査時）:** `/agent/repos/metaverse-simple` = meta-server 同一系列（本番 staging は `meta-server` を `../metaverse-simple` に symlink する運用あり。参照 [`scripts/metasim-staging-setup.sh`](../scripts/metasim-staging-setup.sh)）  
**simple 調査時 HEAD:** `b603b9d8de0b69bbed225a544847dc4d077bcd02`（meta-server 系列 clone、`2026-12-23` 作業時）

## アドオン `addons/webxr-vr` → `addons/xr`

| meta ファイル | sim | 状態 |
|---------------|-----|------|
| `client/*.js`（コア VR ロジック） | 同名（パス `addons/xr/client/`） | 同一またはテナント適応のみ |
| `client/game.js` | `client/game.js` | **テナント適応**（`tenant-paths`, `metaverse-registry-shim`, 動的 CSS） |
| `client/init.js` | `client/init.js` | 軽微差分（重複 init ガード等） |
| `client/vr-ui-helpers.js` | 同名 | **テナント適応**（MSDF URL `import.meta.url`、i18n → `sim-platform-esm`） |
| `client/vr-chat-panel.js` 等 i18n 利用 | 同名 | import 先のみ sim 向け |
| `plugin.json` | `plugin.json` | id `xr`、tenant plugin 形式 |
| `server.js` | `server.js` | tenant plugin 登録のみ |
| — | `metaverse-registry-shim.js` | **sim のみ**（`__tenantPluginClientBridge`） |
| — | `tenant-paths.js` | **sim のみ** |
| — | `sim-platform-esm.js` | **sim のみ** |
| — | `test/client-esm-imports.test.js` | **sim のみ** |

`diff -rq` で差分が出るファイル（挙動追従対象）: `game.js`, `init.js`, `vr-chat-panel.js`, `vr-quick-menu.js`, `vr-settings-panel.js`, `vr-stamp-panel.js`, `vr-ui-helpers.js`, `plugin.json`, `server.js`。

## コア（metaverse-simple / meta-server `public` + `lib`）

| 領域 | meta パス | sim での参照 | 備考 |
|------|-----------|--------------|------|
| Registry | `lib/client-addon-registry.js` | `metaverse-simple/lib/...` | movementDelegate, inputGuard, immersive, graphics override |
| App ループ | `public/js/main.js` | `public/js/tenant-metaverse-app.js` | `isImmersivePresenting`, visibility∨没入 |
| 入力 | `public/js/character-controller.js` | simple 経由 import | `getInputGuard`, `setMovementDelegate` |
| メニュー VR API | `public/js/menu-manager.js` | simple 経由 | `getHelpLinesForVr` 等 |
| ヒント | `public/js/idle-control-hint.js` | simple 経由 | 没入中抑制 |
| DOM | `public/index.html` `#immersive-overlay-root` | `public/tenant.html` | canvas 外ラッパ |

## sim テナント層のみ

| 項目 | ファイル |
|------|----------|
| プラグイン load | `public/js/tenant-plugin-client-loader.js` |
| 有効化 DB | `db/tenant-plugins-registry.js`, `scripts/enable-tenant-plugins.mjs` |
| 全テナント xr | `scripts/enable-xr-all-tenants.mjs`, `lib/tenant-lifecycle.js` |
| 検証 | `e2e/tenant-xr-plugin.spec.js`, `addons/xr/test/*` |
| 開発ハーネス | `public/pre_xr/`, `GET /pre_xr` |

## 意図的に対象外（本計画）

- AR: `qr-ar` / `addons/arxr`
- Quest 没入の CI 自動化（実機チェックリストは `docs/xr/quest-acceptance-checklist.md`）