# metaverse-simple 兄弟リポジトリ（VR コア）

`meta-server-sim` のテナントクライアントは **`../metaverse-simple`** をコアとして import します（[`vite.config.js`](../../vite.config.js)、[`server.js`](../../server.js) の `/metaverse-simple-static`）。

## 本番・ステージングの運用（事実）

[`scripts/metasim-staging-setup.sh`](../../scripts/metasim-staging-setup.sh) では `METASIM_METAVERSE_SIMPLE`（既定 `/home/nagi/meta-server`）を `../metaverse-simple` に **symlink** しています。つまり VR コア拡張点（`lib/client-addon-registry.js`、`character-controller`、`menu-manager` の VR API 等）は **meta-server 系列のクライアント**と同一ソースで供給される構成です。

## VR 移植時の pin

移植作業時に検証した兄弟 clone の HEAD:

- `b603b9d8de0b69bbed225a544847dc4d077bcd02`

別途 `metaverse-simple` 専用リポジトリを使う場合も、上記と同等の VR フックが入ったコミット以降を要求します（一覧は [`porting-matrix.md`](./porting-matrix.md)）。

## 開発 VM

Cloud Agent などで `../metaverse-simple` が無い場合:

```bash
git clone --depth 1 https://github.com/nagi5611/meta-server.git ../metaverse-simple
```

（系列が分離したら、チーム指定の `metaverse-simple` URL に置き換える。）