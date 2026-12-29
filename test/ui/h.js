/* 화면 시험 도우미 — 저장소를 작은 서버로 띄우고 브라우저를 연다. 시험 글은 여기서 지어내 임시 폴더에 둔다(시험을 나란히 돌려도 안 섞이게 프로세스마다 따로) */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
const SHELF = path.join(os.tmpdir(), `aa-viewer-${process.pid}`, '서가');
const SHOTS = path.join(__dirname, 'shots');
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.png': 'image/png'
};
const HEAD = '='.repeat(40);

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html');
    /* 같은 사이트의 웹툴 것(/oremas/js/dcauth.js)은 옆 폴더에서. 없으면 빈 파일로 답한다 */
    const side = url.startsWith('/oremas/');
    const file = path.join(ROOT, side ? '..' : '', url);
    fs.readFile(file, (err, data) => {
      if (err && side) return res.writeHead(200, { 'content-type': TYPES['.js'] }).end('');
      res.writeHead(err ? 404 : 200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(err ? '' : data);
    });
  });
  return new Promise(resolve => server.listen(0, () => resolve(server)));
}

function picture(width, rows) {
  const out = [];
  for (let i = 0; i < rows; i++) out.push('　'.repeat(i % 4) + '／' + '￣'.repeat(width) + '＼　' + (i % 5 === 0 ? '|　가나다 대사예요　|' : ''));
  return out.join('\n');
}

function episode(title, n, body) {
  return `${HEAD}\n${title}\n원문: https://example.com/post/${n}\n${HEAD}\n\n${body}\n\n`;
}

/* 오레마스(줄이 잘린 보관본) 12화와 장이 바뀌는 자리의 10화 · 포케마스 1기 3화와 그 외전 2편 · 주소를 모르는 비열몬 2화와 2기 · 3기 부록 한 편씩 · 오타마스 3편 · 규칙에 안 맞는 글 1편 */
function makeShelf() {
  fs.rmSync(SHELF, { recursive: true, force: true });
  fs.mkdirSync(SHELF, { recursive: true });
  const cut = picture(40, 30)
    .split('\n')
    .map(line => line.slice(0, 30) + ' \n' + line.slice(30))
    .join('\n');
  let ore = '';
  for (let i = 1; i <= 12; i++) ore += episode(`이게 내 포켓몬 마스터님 제${i}화`, i, i === 2 ? cut : picture(20 + i * 6, 40 + i) + '\n\n찾을말' + i);
  fs.writeFileSync(path.join(SHELF, '이게 내 포켓몬 마스터님_001-012화.txt'), ore);
  const late = [
    '19 제1장 에필로그',
    '20 제2장 오프닝',
    '57 제2장 에필로그',
    '58 제3장 오프닝',
    '119 제4장 오프닝',
    '503화',
    '504화',
    '560화',
    '878화 제 7장 오프닝',
    '996화 제 8장 오프닝'
  ];
  const chapters = late.map((name, i) => episode(`이게 내 포켓몬 마스터님 ${name}`, 300 + i, picture(14, 8))).join('');
  fs.writeFileSync(path.join(SHELF, '이게 내 포켓몬 마스터님_0019-0996화.txt'), chapters);
  let poke = '';
  for (let i = 1; i <= 3; i++) poke += episode(`포켓몬 마스터 1기 ${i}화`, 100 + i, picture(30, 300));
  fs.writeFileSync(path.join(SHELF, '포켓몬 마스터 1기_001-003화.txt'), poke);
  fs.writeFileSync(
    path.join(SHELF, '포켓몬 마스터 1기_외전및기타_001-002편.txt'),
    episode('외전 하나', 201, picture(12, 6)) + episode('외전 둘', 202, picture(12, 6))
  );
  const noUrl = [1, 2].map(i => episode(`비열몬 ${i}화`, 400 + i, picture(16, 8)).replace(/원문: .*/, '원문: 모름')).join('');
  fs.writeFileSync(path.join(SHELF, '비열몬_001-002화.txt'), noUrl);
  fs.writeFileSync(path.join(SHELF, '비열몬 2기_023-023화.txt'), episode('비열몬 2기 23화', 403, picture(16, 8)));
  fs.writeFileSync(path.join(SHELF, '비열몬 3기 부록.txt'), episode('비열몬 3기 부록 크리스마스', 404, picture(16, 8)));
  const ota = ['165화', '166~167화', '1184~1185화 【VS 3기 졸업생】'].map((name, i) => episode(`오타마스 ${name}`, 500 + i, picture(16, 8))).join('');
  fs.writeFileSync(path.join(SHELF, '오타마스_0165-1185화.txt'), ota);
  fs.writeFileSync(path.join(SHELF, '다른 이야기.txt'), picture(10, 5));
  return SHELF;
}

async function start(mobile) {
  const server = await serve();
  const browser = await chromium.launch();
  const context = await browser.newContext(
    mobile
      ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
      : { viewport: { width: 1280, height: 800 } }
  );
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
  /* 시험 기계에서는 Pretendard 를 주는 곳에 못 닿는다. 빈 css 로 답해서 그 오류가 결과에 섞이지 않게 한다 */
  await page.route('**/cdn.jsdelivr.net/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
  /* 디스코드 로그인(웹툴 dcauth.js)은 꺼진 것으로 답한다 */
  await page.route('**/rpc/om_dc_conf', route =>
    route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization' },
      body: '{}'
    })
  );
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForSelector('#home .card, .blk pre');
  /* 시험 기계에는 한글 글꼴이 없고 Pretendard 를 주는 곳에도 못 닿아서, 화면 글꼴만 구글 글꼴로 대신한다 */
  await page.addStyleTag({ url: 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700&display=swap' });
  fs.mkdirSync(SHOTS, { recursive: true });
  const stop = async () => {
    await browser.close();
    server.close();
  };
  return {
    page,
    errors,
    stop,
    shot: async name => {
      /* 서가가 밀려 들어오고 나가는 움직임이 끝난 뒤에 찍는다 */
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(SHOTS, name + '.png') });
    }
  };
}

/* 시험 서가의 파일을 모두 골라 불러오고 끝날 때까지 기다린다 */
async function loadShelf(page) {
  const dir = makeShelf();
  const files = fs.readdirSync(dir).map(name => ({ name, mimeType: 'text/plain', buffer: fs.readFileSync(path.join(dir, name)) }));
  await page.setInputFiles('#fileIn', files);
  await page.waitForFunction(() => /불러왔어요/.test(document.querySelector('#toastMsg').textContent));
}

module.exports = { start, loadShelf, SHOTS };
