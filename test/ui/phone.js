/* 폰 너비 — 좁은 화면 여러 가지에서 아무것도 옆으로 넘치지 않고, 두 손가락으로 벌리면 본문만 커진다. node test/ui/phone.js */
const H = require('./h');

const WIDTHS = [430, 384, 360, 320, 280];

/* 화면 오른쪽 밖으로 나간 요소(옆으로 밀어 보는 본문 안쪽과 밀려 나와 있는 목록은 뺀다) */
const spill = page =>
  page.evaluate(() => {
    const edge = document.documentElement.clientWidth + 1;
    return [...document.querySelectorAll('#app *')]
      .filter(e => e.offsetWidth && !e.closest('.lib, .blk pre') && e.getBoundingClientRect().right > edge)
      .map(e => e.id || e.className || e.tagName);
  });

/* 두 손가락을 (x, y) 를 가운데로 gap 배까지 벌린다 */
async function pinch(cdp, x, y, times) {
  const at = gap => [
    { x: x - gap, y, id: 0 },
    { x: x + gap, y, id: 1 }
  ];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(40) });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(40 * (1 + ((times - 1) * i) / 8)) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

(async () => {
  const t = await H.start(true);
  const p = t.page;
  const out = { spill: {} };
  const state = () =>
    p.evaluate(() => ({
      page: visualViewport.scale,
      zoom: Number(AAView.zoom().toFixed(2)),
      slides: document.querySelector('#wrap').scrollWidth > document.querySelector('#wrap').clientWidth,
      chip: document.querySelector('#scaleVal').textContent
    }));
  await H.loadShelf(p);
  for (const width of WIDTHS) {
    await p.setViewportSize({ width, height: 760 });
    await p.evaluate(() => AAHome.show());
    const found = await spill(p);
    for (const mode of ['all', 'block']) {
      await p.evaluate(() => AAReader.open(AAState.state.posts.find(x => /제12화/.test(x.title)).id));
      await p.waitForSelector('.blk pre');
      await p.evaluate(m => AAView.setFitMode(m), mode);
      await p.waitForTimeout(120);
      found.push(...(await spill(p)));
    }
    out.spill[width] = found;
  }
  await p.setViewportSize({ width: 384, height: 760 });
  await p.evaluate(() => AAView.setFitMode('all'));
  await p.waitForTimeout(150);
  await p.evaluate(() => AAReader.open(AAState.state.posts.find(x => /1기 2화/.test(x.title)).id));
  await p.waitForFunction(() => /1기 2화/.test(document.querySelector('#pTitle').textContent) && !!document.querySelector('.blk pre'));
  await t.shot('m_phone_fit');

  /* 처음 여는 폰은 「그림별」. PC 에서 고른 맞춤과 따로 기억하고, 글은 줄이지 않고 화면 안에서 꺾인다 */
  out.fit = await p.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('aav:settings') || '{}');
    return { first: AAState.DEFAULTS.phoneFit, phone: saved.phoneFit, pc: saved.fitMode };
  });
  const long = '【설명】　' + '아주 긴 설명글 '.repeat(20).trim();
  out.talk = await p.evaluate(text => {
    AAView.setFitMode('block');
    AAView.paint(`${'／￣＼'.repeat(12)}\n${text}`);
    const talk = document.querySelector('.talk p');
    const art = document.querySelector('.blk.art');
    const wrap = document.querySelector('#wrap').clientWidth;
    return {
      wraps: talk.clientHeight > 30,
      inside: talk.getBoundingClientRect().width <= wrap + 1,
      artFills: Math.round((art.firstChild.getBoundingClientRect().width / wrap) * 100)
    };
  }, long);
  /* 그림과 글이 같은 배율로 나온다(넘치지 않는 것끼리) */
  out.sameScale = await p.evaluate(() => {
    AAView.paint('／￣＼\n\n【가나다】　안녕하세요');
    return [...document.querySelectorAll('.blk')].map(blk => blk.firstChild.style.transform);
  });
  await t.shot('m_phone_talk');
  await p.evaluate(() => AAView.setFitMode('all'));
  await p.evaluate(() => AAReader.refresh());

  const cdp = await p.context().newCDPSession(p);
  await pinch(cdp, 200, 500, 2);
  out.pinched = await state();
  out.spillZoomed = (await spill(p)).filter(name => name !== 'blk' && name !== 'blk scaled');
  await t.shot('m_phone_pinch');
  await p.click('#scaleVal');
  out.reset = await state();
  /* 머리줄 위에서 벌려도 화면이 통째로 커지지 않는다 */
  await pinch(cdp, 200, 24, 2);
  out.onHeader = await state();
  /* 키운 채로 다음 글을 열면 다시 폭에 맞는다 */
  await pinch(cdp, 200, 500, 2);
  await p.evaluate(() => AAReader.step(-1));
  await p.waitForFunction(() => /1기 1화/.test(document.querySelector('#pTitle').textContent) && AAView.zoom() === 1);
  out.next = await state();
  console.log(JSON.stringify(out, null, 1));
  console.log('errors', JSON.stringify(t.errors));
  await t.stop();
})();
