/**
 * Generate training text for Azure Custom Speech language adaptation.
 * 
 * This fetches all 604 pages of the Quran (word-by-word text) from quran.com API
 * and outputs plain text suitable for upload to Azure Speech Studio.
 * 
 * Usage:
 *   node scripts/generate-custom-speech-training.mjs > training-data.txt
 * 
 * Then upload training-data.txt to Azure Speech Studio:
 *   1. Go to https://speech.microsoft.com/portal
 *   2. Create a Custom Speech project (language: Arabic - Saudi Arabia)
 *   3. Upload training-data.txt as "Plain text" training data
 *   4. Train a new model using the uploaded data
 *   5. Deploy the model and copy the Endpoint ID
 *   6. Paste the Endpoint ID in the app's Settings > Custom Speech Endpoint ID
 */

const API_BASE = 'https://api.quran.com/api/v4';
const TOTAL_PAGES = 604;
const DELAY_MS = 200; // rate-limit courtesy

async function fetchPageVerses(page) {
  const url = `${API_BASE}/verses/by_page/${page}?language=ar&words=true&word_fields=text_uthmani&per_page=50`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Page ${page}: ${res.status}`);
  const data = await res.json();
  return data.verses;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  const lines = [];
  
  console.error(`Fetching ${TOTAL_PAGES} pages from quran.com API...`);
  
  for (let page = 1; page <= TOTAL_PAGES; page++) {
    try {
      const verses = await fetchPageVerses(page);
      
      for (const verse of verses) {
        // Build verse text from words (skip end markers)
        const words = verse.words
          .filter(w => w.char_type_name === 'word')
          .map(w => w.text_uthmani)
          .join(' ');
        
        if (words.trim()) {
          lines.push(words.trim());
        }
      }
      
      if (page % 50 === 0) {
        console.error(`  Progress: ${page}/${TOTAL_PAGES} pages (${lines.length} verses)`);
      }
      
      await sleep(DELAY_MS);
    } catch (err) {
      console.error(`  Error on page ${page}: ${err.message}, retrying...`);
      await sleep(1000);
      page--; // retry
    }
  }
  
  console.error(`\nDone! ${lines.length} verses collected.`);
  console.error('Output written to stdout. Redirect to a file:');
  console.error('  node scripts/generate-custom-speech-training.mjs > training-data.txt\n');
  
  // Output one verse per line (Azure Custom Speech plain text format)
  process.stdout.write(lines.join('\n') + '\n');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
