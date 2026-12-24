/* 깃허브 보관함 — PC 에서 폴더에 쓰고, 가짜 깃허브로 폰에서 연결해 읽는다. node test/ui/remote.js [편 수] */
const H = require('./h');

const REPO = 'me/aa-library';
const TOKEN = 'test-token';
const count = page => page.$eval('#count', e => e.textContent);
const toastHas = (page, re) =>
  page.waitForFunction(src => new RegExp(src).test(document.querySelector('#toastMsg').textContent), re, { timeout: 15000 });

/* 폴더 고르기 창 대신 브라우저 안의 시험 폴더를 준다 */
function fakePicker(page) {
  return page.evaluate(() => {
    window.showDirectoryPicker = () => navigator.storage.getDirectory();
  });
}

/* 쓴 폴더 → {경로: base64} */
function readFolder(page) {
  return page.evaluate(async () => {
    const out = {};
    const walk = async (dir, prefix) => {
      for await (const [name, handle] of dir.entries()) {
        if (handle.kind === 'directory') await walk(handle, prefix + name + '/');
        else {
          const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer());
          out[prefix + name] = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
        }
      }
    };
    await walk(await navigator.storage.getDirectory(), '');
    return out;
  });
}

async function write(page) {
  await page.evaluate(() => (document.querySelector('#toastMsg').textContent = ''));
  await page.click('#openSettings');
  await page.click('#remoteWrite');
  await toastHas(page, 'Push 해 주세요');
  return page.$eval('#toastMsg', e => e.textContent);
}

/* 가짜 api.github.com. hub = {files, private, asked, down, same}. 목록이 그대로면 304 로 답한다 */
function fakeHub(page, hub) {
  return page.route('https://api.github.com/**', route => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (hub.down) return route.abort();
    if (route.request().headers().authorization !== 'Bearer ' + TOKEN) return route.fulfill({ status: 401, headers, body: '{}' });
    const path = new URL(route.request().url()).pathname.replace('/repos/' + REPO, '');
    if (!path) return route.fulfill({ headers, json: { private: hub.private } });
    const name = path.replace('/contents/', '');
    hub.asked.push(name);
    if (!hub.files[name]) return route.fulfill({ status: 404, headers, body: '{}' });
    const etag = `"${hub.files[name].length}"`;
    if (route.request().headers()['if-none-match'] === etag) {
      hub.same++;
      return route.fulfill({ status: 304, headers });
    }
    headers.etag = etag;
    headers['access-control-expose-headers'] = 'ETag';
    return route.fulfill({ headers, body: Buffer.from(hub.files[name], 'base64') });
  });
}

async function connect(page, token) {
  await page.click('#importBtn');
  await page.click('#importMenu [data-open="remote"]');
  await page.fill('#remoteRepo', `https://github.com/${REPO}.git`);
  await page.fill('#remoteToken', token);
  await page.click('#remoteOff button');
}

(async () => {
  const out = {};
  const pc = await H.start(false);
  await H.loadShelf(pc.page);
  await fakePicker(pc.page);
  out.first = await write(pc.page);
  await pc.page.keyboard.press('Escape');
  out.again = await write(pc.page);
  const hub = { files: await readFolder(pc.page), private: false, asked: [], down: false, same: 0 };
  out.files = Object.keys(hub.files);
  await pc.page.click('#openSettings');
  await pc.page.$eval('#remoteHead', e => e.scrollIntoView());
  await pc.shot('d_remote');

  const phone = await H.start(true);
  const p = phone.page;
  await fakeHub(p, hub);
  await connect(p, 'wrong');
  await toastHas(p, '열쇠가 틀렸');
  await connect(p, TOKEN);
  await toastHas(p, '공개 저장소라서');
  hub.private = true;
  await connect(p, TOKEN);
  await toastHas(p, '보관함을 연결했어요');
  out.phone = await count(p);
  out.shelves = await p.$$eval('#home .shelf h2', l => l.map(e => e.firstChild.textContent));
  await phone.shot('m_remote_home');
  hub.asked = [];
  await p.click('#home .card >> nth=0');
  await p.waitForSelector('.blk pre');
  out.askedForOne = [...hub.asked];
  /* 바뀐 것이 없을 때 다시 열면 목록을 또 내려받지 않는다 */
  await p.reload();
  await p.waitForSelector('.blk pre');
  await p.waitForTimeout(500);
  out.notModified = hub.same;
  /* 인터넷이 끊기면: 받은 묶음의 글은 열리고, 안 받은 글은 까닭을 적는다 */
  hub.down = true;
  await p.evaluate(() => AAReader.open(AAState.state.posts.find(x => /제2화/.test(x.title)).id));
  await p.waitForSelector('.blk pre');
  await p.evaluate(() => AAReader.open(AAState.state.posts.find(x => /1기 3화/.test(x.title)).id));
  await p.waitForFunction(() => /인터넷/.test(document.querySelector('#wrap').textContent));
  hub.down = false;
  /* 전부 받아 두기 → 본문이 PC 와 같다 */
  await p.click('#openSettings');
  await p.$eval('#remoteHead', e => e.scrollIntoView());
  await phone.shot('m_remote_on');
  await p.click('#remoteAll');
  await toastHas(p, '모두 받아');
  const bodies = page =>
    page.evaluate(async () => {
      const all = {};
      for (const x of AAState.state.posts) all[x.title] = await AAStore.readText(x.id);
      return JSON.stringify(Object.entries(all).sort());
    });
  out.sameBodies = (await bodies(pc.page)) === (await bodies(p));
  /* 폰에서 지운 글은 다시 열어도 안 돌아오고, PC 에서 더한 글은 온다 */
  await p.evaluate(() => AAReader.open(AAState.state.posts.find(x => /제5화/.test(x.title)).id));
  await p.waitForSelector('.blk pre');
  await p.evaluate(() => AAReader.remove());
  await pc.page.evaluate(() => AALibrary.addPasted('새로 더한 글', '／￣＼ 새 글이에요'));
  out.third = await write(pc.page);
  hub.files = await readFolder(pc.page);
  await p.reload();
  await toastHas(p, '새 글 1편');
  out.afterSync = await count(p);
  await p.click('#openSettings');
  await p.click('#remoteCut');
  await toastHas(p, '연결을 끊었어요');
  out.afterCut = await count(p);
  /* 통째로 한 편이 되었던 파일을 다시 넣으면 화별로 바뀐다 */
  out.whole = await pc.page.evaluate(async () => {
    const file = '묶음 이야기_001-002화.txt';
    const bar = '='.repeat(40);
    await AAStore.putBatch(
      [AAImport.makePost({ title: '묶음 이야기_001-002화', text: '옛날 통째 글', source: file }, 0, 1)].map(
        x => (AAState.state.posts.push(x.meta), x)
      )
    );
    const text = [1, 2].map(n => `${bar}\n묶음 이야기 ${n}화\nhttps://example.com/${n}\n${bar}\n\n／￣＼\n`).join('\n');
    await AALibrary.importFiles([new File([text], file)]);
    return AAState.state.posts.filter(x => x.source === file).map(x => x.title);
  });
  console.log(JSON.stringify(out, null, 1));
  const real = phone.errors.filter(e => !/Failed to load resource/.test(e));
  console.log('errors', JSON.stringify([...pc.errors, ...real]));
  await pc.stop();
  await phone.stop();
})();
