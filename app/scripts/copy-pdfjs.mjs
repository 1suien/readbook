// 把 pdf.js 的 CMap 与标准字体拷进 public/pdfjs，供离线 PDF 渲染使用。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const src = path.join(root, 'node_modules', 'pdfjs-dist')
const dest = path.join(root, 'public', 'pdfjs')

function copyDir(from, to) {
  if (!fs.existsSync(from)) return 0
  fs.mkdirSync(to, { recursive: true })
  let n = 0
  for (const name of fs.readdirSync(from)) {
    const a = path.join(from, name)
    const b = path.join(to, name)
    const st = fs.statSync(a)
    if (st.isDirectory()) n += copyDir(a, b)
    else { fs.copyFileSync(a, b); n++ }
  }
  return n
}

const n1 = copyDir(path.join(src, 'cmaps'), path.join(dest, 'cmaps'))
const n2 = copyDir(path.join(src, 'standard_fonts'), path.join(dest, 'standard_fonts'))
console.log(`[copy-pdfjs] cmaps=${n1} standard_fonts=${n2}`)
