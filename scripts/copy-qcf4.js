// Copies QCF4 font and page data from node_modules/quran-qcf4 to public/
import { cpSync, mkdirSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const src = resolve(root, 'node_modules/quran-qcf4');
const pubFonts = resolve(root, 'public/fonts/qcf4');
const pubData = resolve(root, 'public/data/qcf4');

if (!existsSync(src)) {
  console.error('quran-qcf4 not installed. Run: npm install');
  process.exit(1);
}

mkdirSync(pubFonts, { recursive: true });
mkdirSync(resolve(pubData, 'pages'), { recursive: true });

cpSync(resolve(src, 'fonts-woff2'), pubFonts, { recursive: true });
cpSync(resolve(src, 'pages'), resolve(pubData, 'pages'), { recursive: true });
cpSync(resolve(src, 'font-map.json'), resolve(pubData, 'font-map.json'));
cpSync(resolve(src, 'verses.json'), resolve(pubData, 'verses.json'));

console.log('✓ QCF4 assets copied to public/');
