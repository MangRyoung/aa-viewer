/* 서가 묶음 — PC 에서 묶은 파일을 빈 폰에서 연다(글 · 폴더 · 읽은 기록), 끊긴 파일은 이어 연다. node test/ui/pack.js [편 수] */
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('./h');

const EXTRA = Number(process.argv[2] || 0);
const count = page => page.$eval('#count', e => e.textContent);
const toastHas = (page, re) =>
  page.waitForFunction(src => new RegExp(src).test(document.querySelector('#toastMsg').textContent), re, { timeout: 180000 });

/* 많은 양 시험: 한 편 45만 자쯤의 글을 저장소에 바로 넣는다 */
function fillMany(page, n) {
  return page.evaluate(async total => {
    for (let i = 0; i < total; i++) {
      let text = '';
      for (let k = 0; k < 9000; k++) text += '　'.repeat((k * 7 + i) % 30) + '／￣' + ((k * 7919 + i * 31) % 99991) + '＼　대사 줄이에요\n';
      const post = AAImport.makePost({ title: `많은 글 ${i + 1}화`, text, source: '많은 글_0001-9999화.txt' }, i, Date.now());
      await AAStore.putBatch([post]);
      AAState.state.posts.push(post.meta);
    }
    AAList.refresh();
  }, n);
}

(async () => {
  const out = {};
  const pc = await H.start(false);
  await H.loadShelf(pc.page);
  await pc.page.click('#home .card-main >> nth=0');
  await pc.page.waitForSelector('.blk pre');
  await pc.page.keyboard.press('m');
  await pc.page.evaluate(() => {
    const folder = AAShelf.createFolder();
    folder.name = '내 폴더';
    AAShelf.moveSeries('다른 이야기', folder.id, null);
  });
  if (EXTRA) await fillMany(pc.page, EXTRA);
  const body = await pc.page.evaluate(() => AAStore.readText(AAState.state.posts[3].id));
  out.pc = await count(pc.page);
  await pc.page.click('#openSettings');
  await pc.page.$eval('#packOut', e => e.scrollIntoView({ block: 'center' }));
  await pc.shot('d_pack');
  let t0 = Date.now();
  const [dl] = await Promise.all([pc.page.waitForEvent('download', { timeout: 180000 }), pc.page.click('#packOut')]);
  const file = path.join(os.tmpdir(), `test-${process.pid}.aapack`);
  await dl.saveAs(file);
  out.name = dl.suggestedFilename();
  out.sizeMB = +(fs.statSync(file).size / 1048576).toFixed(2);
  out.buildMs = Date.now() - t0;

  const phone = await H.start(true);
  await phone.page.click('#importBtn');
  await phone.shot('m_pack_menu');
  await phone.page.keyboard.press('Escape');
  /* 뒤가 잘린 파일 → 들어간 데까지 넣고 알려 준다 → 온전한 파일을 열면 이어진다 */
  const cut = path.join(os.tmpdir(), `cut-${process.pid}.aapack`);
  const whole = fs.readFileSync(file);
  fs.writeFileSync(cut, whole.subarray(0, Math.floor(whole.length * 0.6)));
  await phone.page.setInputFiles('#packIn', cut);
  await toastHas(phone.page, '중간에 끊겨');
  out.cut = await count(phone.page);
  t0 = Date.now();
  await phone.page.setInputFiles('#packIn', file);
  await toastHas(phone.page, '넣었어요 · .*이미 있어요$');
  out.openMs = Date.now() - t0;
  out.phone = await count(phone.page);
  await phone.shot('m_pack_done');
  await phone.page.reload();
  await phone.page.waitForSelector('#home .shelf');
  out.shelves = await phone.page.$$eval('#home .shelf-head', l => l.map(e => e.textContent));
  out.readKept = await phone.page.evaluate(() => Object.keys(AAState.state.read).length);
  out.sameBody =
    (await phone.page.evaluate(() => AAStore.readText(AAState.state.posts.find(p => /제4화/.test(p.title)).id))) ===
    (await pc.page.evaluate(() => AAStore.readText(AAState.state.posts.find(p => /제4화/.test(p.title)).id)));
  out.bodyLength = body.length;
  await phone.page.click('#home .card-main >> nth=0');
  await phone.page.waitForSelector('.blk pre');
  await phone.page.setInputFiles('#packIn', { name: '아무거나.txt', mimeType: 'text/plain', buffer: Buffer.from('묶음이 아님') });
  await toastHas(phone.page, '파일이 아니에요');
  console.log(JSON.stringify(out, null, 1));
  console.log('errors', JSON.stringify([...pc.errors, ...phone.errors]));
  await pc.stop();
  await phone.stop();
  [file, cut].forEach(f => fs.unlinkSync(f));
})();
