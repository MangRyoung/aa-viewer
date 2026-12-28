/* 기기끼리 이어 읽기 — PC 와 폰이 가짜 서버(supabase/aav_sync.sql 과 같은 규칙) 하나로 읽음 · 읽던 자리를 맞춘다. node test/ui/sync.js */
const H = require('./h');

const TOKEN = 'token-for-test-0123456789';
const toastHas = (page, re) =>
  page.waitForFunction(src => new RegExp(src).test(document.querySelector('#toastMsg').textContent), re, { timeout: 8000 });

/* 서버: db = {rows: id → [id, r, ra, p, pa, v], v, dead(로그인 표가 끝남), sent(마지막 요청)} */
function answer(db, fn, body) {
  if (fn === 'om_login') return body.p_id === 'dana' && body.p_pw === 'pw' ? TOKEN : null;
  if (fn !== 'aav_sync' || db.dead || body.p_token !== TOKEN) return null;
  db.sent = body.p_recs;
  for (const x of body.p_recs) {
    const a = db.rows.get(x.id) || [x.id, null, 0, null, 0, 0];
    const ra = x.ra || 0;
    const pa = x.pa || 0;
    if (ra <= a[2] && pa <= a[4]) continue;
    const r = ra > a[2] ? x.r : a[1];
    const p = pa > a[4] && x.p !== undefined ? x.p : a[3];
    db.rows.set(x.id, [x.id, r, Math.max(ra, a[2]), p, Math.max(pa, a[4]), ++db.v]);
  }
  const recs = [...db.rows.values()].filter(row => row[5] > body.p_since).map(row => row.slice(0, 5));
  return { v: db.v, recs };
}

function fakeServer(page, db) {
  return page.route('**/rest/v1/rpc/*', route => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (db.down) return route.abort();
    const fn = route.request().url().split('/').pop();
    return route.fulfill({ headers, contentType: 'application/json', body: JSON.stringify(answer(db, fn, route.request().postDataJSON())) });
  });
}

const open = (page, re) =>
  page
    .evaluate(src => AAReader.open(AAState.state.posts.find(x => new RegExp(src).test(x.title)).id, true), re)
    .then(() =>
      page.waitForFunction(src => new RegExp(src).test(document.querySelector('#pTitle').textContent) && !!document.querySelector('.blk pre'), re)
    );
const readTitles = page =>
  page.evaluate(() =>
    AAState.state.posts
      .filter(x => AAState.state.read[x.id])
      .map(x => x.title)
      .sort()
  );
/* 화면 맨 위에 걸린 줄 번호 */
const topLine = page => page.evaluate(() => Math.round(AAView.spot() * AAView.paintedText().split('\n').length));
const sync = page => page.evaluate(() => AASync.run());

async function login(page, id, pw) {
  await page.click('#openSettings');
  await page.fill('#syncId', id);
  await page.fill('#syncPw', pw);
  await page.click('#syncGo');
}

(async () => {
  const out = {};
  const db = { rows: new Map(), v: 0, down: false, dead: false, sent: [] };
  const [pc, phone] = await Promise.all([H.start(false), H.start(true)]);
  const a = pc.page;
  const b = phone.page;
  for (const page of [a, b]) {
    await fakeServer(page, db);
    await H.loadShelf(page);
  }

  /* 로그인 전에 읽은 화와 자리도 로그인하면 올라간다 */
  await a.evaluate(() => AAHome.show());
  await open(a, '1기 1화');
  await a.evaluate(() => AAReader.step(1));
  await a.waitForTimeout(300);
  await a.evaluate(() => (document.querySelector('#main').scrollTop = 2500));
  await a.waitForTimeout(500);
  await pc.shot('d_sync_before');
  await login(a, 'dana', '틀림');
  await toastHas(a, '맞지 않아요');
  await a.fill('#syncPw', 'pw');
  await a.click('#syncGo');
  await toastHas(a, '로그인했어요');
  await a.$eval('#syncHead', e => e.scrollIntoView());
  await pc.shot('d_sync_on');
  out.pcLine = await topLine(a);

  /* 폰: 로그인하면 서가의 「이어 읽기」 가 PC 에서 읽던 화가 되고, 화면이 달라도 같은 줄에서 열린다 */
  await b.evaluate(() => AAHome.show());
  await phone.shot('m_sync_home_off');
  await login(b, 'dana', 'pw');
  await toastHas(b, '로그인했어요');
  await b.$eval('#syncHead', e => e.scrollIntoView());
  await phone.shot('m_sync_on');
  await b.keyboard.press('Escape');
  out.phoneRead = await readTitles(b);
  out.phoneHero = await b.$eval('#home .hero-title', e => e.textContent);
  await phone.shot('m_sync_home');
  await b.click('#home .hero');
  await b.waitForSelector('.blk pre');
  await b.waitForTimeout(500);
  out.phoneLine = await topLine(b);
  await phone.shot('m_sync_read');

  /* 되돌아가 연 것만으로는 「마지막에 읽던 때」 가 바뀌지 않는다 */
  out.noEcho = await b.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('aav:syncOut') || '{}')).length);

  /* 폰에서 다음 화를 읽다가 PC 로 돌아오면 알려 주고, 누르면 그 자리로 */
  await b.evaluate(() => AAReader.step(1));
  await b.waitForTimeout(300);
  await b.evaluate(() => (document.querySelector('#main').scrollTop = 900));
  await b.waitForTimeout(500);
  await sync(b);
  out.phoneToast = await b.evaluate(() => document.querySelector('#toastMsg').textContent);
  await a.keyboard.press('Escape');
  await sync(a);
  await toastHas(a, '다른 기기에서');
  out.pcToast = await a.$eval('#toastMsg', e => e.textContent);
  await pc.shot('d_sync_toast');
  await a.click('#toastAct');
  await a.waitForFunction(() => /1기 3화/.test(document.querySelector('#pTitle').textContent) && !!document.querySelector('.blk pre'));
  await a.waitForTimeout(500);
  out.sameLine = Math.abs((await topLine(a)) - (await topLine(b))) <= 1;
  out.pcRead = await readTitles(a);

  /* 인터넷이 없을 때 푼 읽음은 남아 있다가 이어지면 간다 */
  db.down = true;
  await a.evaluate(() => AAReader.step(-1));
  await a.evaluate(() => AAReader.toggleRead());
  await sync(a);
  out.kept = await a.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('aav:syncOut'))).length > 0);
  await a.reload();
  await a.waitForSelector('.blk pre');
  db.down = false;
  await a.waitForTimeout(100);
  await sync(a);
  await sync(a);
  await sync(b);
  out.unread = await readTitles(b);

  /* 로그인 표가 끝나면 기록은 두고 로그인만 풀린다. 웹툴에 로그인돼 있으면 한 번에 잇는다 */
  db.dead = true;
  await sync(b);
  out.expired = [await b.evaluate(() => AASync.who()), (await readTitles(b)).length];
  db.dead = false;
  await b.evaluate(token => localStorage.setItem('om_acct', JSON.stringify({ token, uid: 'dana' })), TOKEN);
  await b.evaluate(() => AASettings.openAt('#syncHead'));
  await phone.shot('m_sync_borrow');
  await b.click('#syncBorrow');
  await b.waitForFunction(() => AASync.who() === 'dana');

  /* 로그아웃해도 이 기기의 기록은 남는다 */
  await a.evaluate(() => AASync.logout());
  out.afterLogout = [await a.evaluate(() => AASync.who()), (await readTitles(a)).length];
  out.noTitles = !/포켓몬|화/.test(JSON.stringify([...db.rows.values()]));
  console.log(JSON.stringify(out, null, 1));
  const real = [...pc.errors, ...phone.errors].filter(e => !/Failed to load resource/.test(e));
  console.log('errors', JSON.stringify(real));
  await pc.stop();
  await phone.stop();
})().catch(e => {
  console.log(String(e).slice(0, 600));
  process.exit(1);
});
