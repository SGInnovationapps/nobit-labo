import { cpSync, createReadStream, existsSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

// PDF 教材のビューアー（pdf.js）が読む文字の対応表・標準フォント・画像の復号（wasm）を /pdfjs/ に置く（仕様書 v2.0 12-2）。
// 日本語のフォントを埋め込んでいない PDF は、文字の対応表（cmaps）がないと文字が出ない
const PDFJS_DIRS = ['cmaps', 'standard_fonts', 'wasm', 'iccs']
function pdfjsAssets(): Plugin {
  const from = fileURLToPath(new URL('./node_modules/pdfjs-dist/', import.meta.url))
  let outDir = 'dist'
  return {
    name: 'pdfjs-assets',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use('/pdfjs/', (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, '')
        if (!PDFJS_DIRS.includes(rel.split('/')[0]) || rel.includes('..')) return next()
        const file = join(from, rel)
        if (!existsSync(file) || !statSync(file).isFile()) return next()
        if (file.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm')
        createReadStream(file).pipe(res)
      })
    },
    closeBundle() {
      for (const d of PDFJS_DIRS) cpSync(join(from, d), join(outDir, 'pdfjs', d), { recursive: true })
    },
  }
}

// アプリの版：Cloudflare のビルドではコミットの先頭7文字、手元ではビルドした日時（UTC）
const appVersion =
  process.env.WORKERS_CI_COMMIT_SHA?.slice(0, 7) ??
  process.env.GITHUB_SHA?.slice(0, 7) ??
  new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-')

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), pdfjsAssets()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  build: {
    rolldownOptions: {
      output: {
        // ライブラリをアプリ本体と分ける。配信のたびに変わるのは本体だけになり、
        // LINE で開き直したときにライブラリは端末に残ったものを使える（public/_headers で1年キャッシュ）
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
            { name: 'liff', test: /node_modules[\\/]@line[\\/]/ },
            { name: 'qrcode', test: /node_modules[\\/](qrcode|pngjs|dijkstrajs|encode-utf8)[\\/]/ },
          ],
        },
      },
    },
  },
})
