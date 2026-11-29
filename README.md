# Flying Tent Atelier

てんとのアトリエ — *Curiosity into Creation.* 好奇心から、ものづくり。

GitHub Organization [flying-tent](https://github.com/flying-tent) の公式サイトです。
https://flying-tent.github.io/ で公開しています。

## しくみ

```
data/*.json ──(node scripts/build.mjs)──▶ _site/ ──(GitHub Actions)──▶ GitHub Pages
```

- **HTML / CSS / JavaScript だけ**の静的サイトです。サーバーやデータベースは使いません。
- 作品やお知らせは `data/` の JSON に書き、ビルドスクリプトが HTML を生成します。HTML を直接書き換える必要はありません。
- ビルドに使うのは Node.js の標準機能だけで、**npm の依存パッケージはありません**(`npm install` 不要)。
- `main` に push すると GitHub Actions がビルド・チェックし、問題がなければ公開します。PR ではチェックだけ行います。

```
data/
  site.json      サイト名、紹介文、GitHub / X のリンク
  works.json     作品と制作中のプロジェクト
  journal.json   Journal の記事
assets/          CSS・JS・フォント・画像(そのまま公開されます)
static/          favicon・OGP 画像など、サイト直下に置くファイル
scripts/
  build.mjs      JSON から _site/ を生成
  test.mjs       生成物のチェック(XSS につながる書き方、外部読み込み、リンク切れ)
tools/           OGP 画像とアイコンを作り直すときの補助スクリプト(ビルドには不要)
```

## 手元で確認する

```sh
npm test          # ビルド + チェック
npm run serve     # http://localhost:8000 で表示(Python 3 が必要)
```

## 作品を追加する

`data/works.json` に1件追加します。

```json
{
  "slug": "my-app",
  "title": "作品名",
  "status": "in-development",
  "category": "Web App",
  "summary": "一覧に出る一文の紹介。",
  "description": ["詳細ページの本文(段落ごとに1要素)。"],
  "cover": "/assets/img/works/my-app.svg",
  "coverAlt": "画像の内容を説明する文",
  "links": {
    "site": "https://flying-tent.github.io/my-app/",
    "repository": "https://github.com/flying-tent/my-app"
  },
  "tags": ["キーワード"]
}
```

| 項目 | 内容 |
| --- | --- |
| `slug` | 詳細ページの URL(`/works/<slug>/`)。半角英小文字・数字・ハイフン |
| `status` | `released` … Selected Works に表示 / `in-development` … In the Workshop に表示 / `paused` … Workshop に「Paused」で表示 |
| `links` | `site`(作品のサイト)、`repository`(ソース)。どちらも任意。**https の URL かサイト内パスのみ** |
| `cover` | 任意。`/assets/img/works/` に置いた画像。16:10 くらいが収まりのよい比率です |

**完成したら**、`status` を `"in-development"` から `"released"` に変えるだけで Selected Works に移ります。並び順は JSON の順番です。

## Journal の記事を追加する

`data/journal.json` に追加すると `/journal/<slug>/` が作られ、RSS(`/feed.xml`)とフッターの RSS アイコンも自動で出ます。

```json
{
  "slug": "hello",
  "date": "2026-12-01",
  "title": "記事のタイトル",
  "summary": "一覧に出る要約。",
  "body": ["本文の段落1", "本文の段落2"]
}
```

本文はプレーンテキストです(HTML は書けません。安全のため、すべて文字として表示されます)。

## X のリンクを表示する

`data/site.json` の `links.x` に X のプロフィール URL(`https://x.com/...`)を入れると、フッターにアイコンが出ます。`null` の間は表示しません。

## 公開の設定(最初に1回)

1. リポジトリの **Settings → Pages → Build and deployment → Source** を **GitHub Actions** にする
2. **Settings → Code security** で **Secret scanning / Push protection / Dependabot alerts / Dependabot security updates** を有効にする

## 素材とライセンス

- 欧文書体 [Jost](https://github.com/indestructible-type/Jost)(SIL Open Font License 1.1、`assets/fonts/OFL-Jost.txt`)。Latin の範囲だけに絞って同梱しています。
- イラスト・ロゴはこのリポジトリのためにSVGで描いたものです。

セキュリティについては [SECURITY.md](SECURITY.md) を参照してください。
