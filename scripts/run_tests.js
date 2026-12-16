/**
 * 公式テストランナー (scripts/run_tests.js)
 * ローカル HTTP サーバーを起動し、Headless Chrome / Edge で
 * tests/unit_tests.html と tests/gas_tests.html を実行して FAIL: 0 を検証する。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const root = path.resolve(__dirname, '..');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium'
  ].filter(Boolean);
  return candidates.find(p => fs.existsSync(p));
}

function runBrowser(browserPath, url, tmpProfile) {
  return new Promise((resolve, reject) => {
    execFile(browserPath, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-extensions',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      `--user-data-dir=${tmpProfile}`,
      '--virtual-time-budget=3000',
      '--dump-dom',
      url
    ], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, timeout: 25000 }, (err, stdout, stderr) => {
      if (err) reject(new Error(err.message + (stderr ? '\nSTDERR: ' + stderr : '')));
      else resolve(stdout);
    });
  });
}

const browser = findBrowser();
if (!browser) {
  console.error('ERROR: Headless Chrome / Edge executable not found.');
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const cleanUrl = (req.url || '/').split('?')[0];
  const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
  const full = path.join(root, rel);
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(full);
  res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'einou-test-'));
  let hasFailure = false;

  try {
    for (const testPage of ['tests/unit_tests.html', 'tests/gas_tests.html']) {
      console.log('==============================');
      console.log(`RUNNING: ${testPage}`);
      const dom = await runBrowser(browser, `http://127.0.0.1:${port}/${testPage}`, tmpProfile);
      const sumMatch = dom.match(/<div id="summary"[^>]*>([\s\S]*?)<\/div>/);
      const summaryText = sumMatch ? sumMatch[1].replace(/<[^>]+>/g, '').trim() : 'NOT FOUND';
      const isPassClass = sumMatch ? /class="pass"/.test(sumMatch[0]) : false;
      console.log(`SUMMARY: ${summaryText}`);

      const resultsMatch = dom.match(/<pre id="results"[^>]*>([\s\S]*?)<\/pre>/);
      const resultsText = resultsMatch ? resultsMatch[1] : '';
      const failLines = resultsText.split(/\r?\n/).filter(l => l.startsWith('FAIL:'));
      if (!isPassClass || !summaryText.includes('FAIL: 0') || failLines.length > 0) {
        hasFailure = true;
        console.error('FAILURES DETECTED:');
        failLines.forEach(l => console.error('  ' + l));
      }
    }
  } catch (e) {
    hasFailure = true;
    console.error('TEST RUNNER ERROR:', e.message);
  } finally {
    server.close();
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch (_) {}
    process.exit(hasFailure ? 1 : 0);
  }
});
