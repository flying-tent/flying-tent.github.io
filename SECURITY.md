# セキュリティ

## 脆弱性の報告

このサイトの脆弱性を見つけた場合は、公開の Issue ではなく、GitHub の
**Security → Report a vulnerability**(Private vulnerability reporting)からお知らせください。

## このサイトでの対策

### 構成

- 静的ファイルのみ(サーバー処理・データベース・フォーム・Cookie・アクセス解析なし)
- npm の依存パッケージなし。外部 CDN・外部フォント・外部スクリプトの読み込みなし
- JavaScript はスマートフォンのメニュー開閉(`assets/js/menu.js`)だけ

### XSS 対策

- ページの HTML はビルド時に生成し、ブラウザ側で `innerHTML` などによる HTML の組み立ては行わない
- JSON の文字列はすべてエスケープしてから HTML に入れる(`scripts/build.mjs` の `html` テンプレート)
- URL は `https:` かサイト内パス(`/` 始まり)だけを許可。`javascript:` や `//` 始まりなどはビルドエラーにして公開させない
- 外部リンクには `rel="noopener noreferrer"`
- `scripts/test.mjs` が CI で毎回、インラインスクリプト・イベント属性・外部読み込み・リンク切れを検査する

### Content Security Policy

GitHub Pages では HTTP レスポンスヘッダーを設定できないため、各ページの `<meta http-equiv="Content-Security-Policy">` で設定しています。

```
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self';
connect-src 'none'; manifest-src 'self'; base-uri 'self'; form-action 'none'; object-src 'none';
upgrade-insecure-requests
```

`unsafe-inline` / `unsafe-eval` は使っていません(インラインの `<script>`・`style` 属性も使わない)。

**meta タグでは効かないもの**(HTTP ヘッダーが必要):

| 項目 | 影響 | 現状 |
| --- | --- | --- |
| `frame-ancestors`(クリックジャッキング対策) | 他サイトの iframe に埋め込まれるのを防げない | 未対応。ログインや操作を伴うページが無いため影響は小さい |
| `X-Frame-Options` | 同上 | 未対応 |
| `report-uri` / `report-to` | 違反の報告を受け取れない | 未対応 |
| `Strict-Transport-Security` | 初回アクセスが HTTP の場合の保護が弱い | Settings → Pages の「Enforce HTTPS」で HTTPS へリダイレクトする |
| その他のヘッダー(`Permissions-Policy` など) | — | 設定できない。GitHub Pages が付与するヘッダーは公開後に確認する |

将来、独自ドメインで Cloudflare Pages / Netlify などに移す場合は、上の meta の内容に
`frame-ancestors 'none'` を加えたものを HTTP ヘッダーとして設定してください。

### GitHub Actions

- ワークフロー全体の既定権限は `permissions: {}`。ビルドは `contents: read`、公開ジョブだけ `pages: write` と `id-token: write`
- PR ではビルドとチェックのみ。公開は `main` のときだけ
- Action はすべて公式(`actions/*`)で、コミット SHA で固定。Dependabot が週1回、7日のクールダウン付きで更新 PR を作る
- `actions/checkout` は `persist-credentials: false`
- Secrets は使っていない
