process.chdir(
  String.raw`C:\Users\mazmil\.copilot\session-state\339ec47c-e183-45b5-814e-1d518f677330\files\logo-mushaf\mono`,
)
import sharp from 'sharp'
import { readFileSync, readdirSync } from 'fs'

const files = readdirSync('.').filter((f) => f.endsWith('.svg')).sort()
for (const f of files) {
  await sharp(Buffer.from(readFileSync(f, 'utf8')), { density: 512 })
    .resize(256, 256)
    .png()
    .toFile(f.replace(/\.svg$/, '.png'))
}
const pngs = files.map((f) => f.replace(/\.svg$/, '.png'))
const pad = 16
await sharp({
  create: {
    width: pngs.length * (256 + pad) + pad,
    height: 256 + pad * 2,
    channels: 3,
    background: { r: 245, g: 245, b: 244 },
  },
})
  .composite(pngs.map((f, i) => ({ input: f, top: pad, left: pad + i * (256 + pad) })))
  .png()
  .toFile('mono-sheet.png')
console.log(pngs.join('  '))
