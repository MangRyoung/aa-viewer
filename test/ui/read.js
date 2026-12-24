/* 불러오기 → 서가 첫 화면 → 읽기(줄이 안 꺾임 · 폭 맞춤 · 줄 정리 · 읽음 · 화 끝 카드) → 검색 → 정리 → 설정. node test/ui/read.js (+ m = 모바일) */
const H = require('./h');

(async () => {
  const mobile = process.argv[2] === 'm';
  const t = await H.start(mobile);
  const p = t.page;
  const tag = mobile ? 'm_' : 'd_';
  const out = {};
  const text = sel => p.$eval(sel, e => e.textContent);
  /* 제목이 먼저 바뀌고 본문은 저장소에서 읽은 뒤에 그려진다 → 둘 다 기다린다 */
  const title = re =>
    p.waitForFunction(src => new RegExp(src).test(document.querySelector('#pTitle').textContent) && !!document.querySelector('.blk pre'), re);
  const openList = async () => {
    const closed = await p.evaluate(() => !document.querySelector('#shell').classList.contains('open'));
    if (mobile && closed) await p.click('#mList');
  };
  const more = async item => {
    await p.click(mobile ? '#mMore' : '#moreBtn');
    await p.click(`#moreMenu [data-more="${item}"]`);
  };

  /* 처음: 예시 글이 서가 카드로 보인다 */
  out.sampleCards = await p.$$eval('#home .card', l => l.length);
  await t.shot(tag + 'first');

  await H.loadShelf(p);
  await p.waitForSelector('#home .shelf');
  out.shelves = await p.$$eval('#home .shelf-name', l => l.map(e => e.textContent));
  out.cards = await p.$$eval('#home .card-name', l => l.map(e => e.textContent));
  await t.shot(tag + 'home');

  /* 외전은 본편 카드에 붙고, 폴더 이름 줄을 누르면 접혔다가 다시 열어도 그대로다 */
  out.side = await p.$$eval('#home .card-side', l => l.map(e => e.textContent));
  await p.click('#home .shelf-head >> nth=1');
  out.folded = await p.$$eval('#home .shelf', l => l.map(e => e.querySelectorAll('.card').length));
  await t.shot(tag + 'home_folded');
  await p.reload();
  await p.waitForSelector('#home .shelf');
  out.foldKept = await p.$$eval('#home .shelf.closed', l => l.length);
  await p.click('#home .shelf-head >> nth=1');

  /* 카드를 누르면 그 작품의 첫 화가 열린다 */
  await p.click('#home .card-main >> nth=0');
  await p.waitForSelector('.blk pre');
  out.opened = [await text('#pSeries'), await text('#pTitle'), await text('#pIndex')];

  /* 넓은 화(12화): 줄이 꺾이지 않고(줄 수 × 줄 높이 = pre 높이), 화면 폭에 맞게 줄어든다 */
  await openList();
  await p.click('#list button[data-id] >> text=제12화');
  await title('제12화');
  out.wrap = await p.evaluate(() => {
    const pre = document.querySelector('.blk pre');
    const lines = pre.textContent.split('\n').length;
    return { lines, height: pre.offsetHeight / (parseFloat(getComputedStyle(pre).lineHeight) * lines) };
  });
  out.scale = await text('#scaleVal');
  out.overflow = await p.evaluate(() => document.querySelector('#main').scrollWidth > document.querySelector('#main').clientWidth);
  out.font = await p.evaluate(() => [...document.fonts].some(f => f.family.includes('Saitamaar') && f.status === 'loaded'));
  await t.shot(tag + 'read');

  /* 폭 맞춤 세 가지 */
  out.fit = [];
  for (const mode of ['block', 'off', 'all']) {
    await p.click(`#fitSeg [data-fit="${mode}"]`);
    await p.waitForTimeout(120);
    out.fit.push(await p.$eval('#wrap', e => e.className));
  }

  /* 화 끝 카드로 이전 글에 갔다가 다음 글로 → 읽음 표시와 진행 */
  await p.click('#endCard .end-prev');
  await title('제11화');
  await p.click(mobile ? '.mnav [data-step="1"]' : '.rtools [data-step="1"]');
  await title('제12화');
  out.read = await p.$$eval('#list button.read .t', l => l.map(e => e.textContent));
  out.seriesProgress = await p.$eval('#list li.ser .cnt', e => e.textContent);
  await p.evaluate(() => document.querySelector('#main').scrollTo(0, 99999));
  await t.shot(tag + 'end');

  /* 줄이 잘린 화(2화): 오레마스 폴더는 자동으로 줄 정리. 메뉴에서 끄고 켠다 */
  await openList();
  await p.click('#list button[data-id] >> text=제2화');
  await title('제2화');
  await p.waitForSelector('#notice:not([hidden])');
  out.notice = (await text('#notice')).slice(0, 30);
  out.fixedLines = await p.$eval('#wrap', e => e.textContent.split('\n').length);
  await more('repair');
  out.rawLines = await p.$eval('#wrap', e => e.textContent.split('\n').length);
  await p.click(mobile ? '#mMore' : '#moreBtn');
  await t.shot(tag + 'menu');
  await p.click('#moreMenu [data-more="repair"]');

  /* 제목 검색 → 본문 검색 */
  await openList();
  await p.fill('#q', '찾을말7');
  await p.waitForSelector('#list li.deep');
  await p.click('#list li.deep button');
  await p.waitForSelector('#list li.grp');
  out.deep = await p.$$eval('#list li.ep', l => l.map(e => e.textContent.slice(0, 30)));
  await t.shot(tag + 'search');
  await p.fill('#q', '');
  await p.waitForSelector('#list li.fold');

  /* 정리: 새 폴더 만들고 이름 붙이고, 미분류의 시리즈를 손잡이로 끌어 넣기 */
  await p.click('#editBtn');
  await p.click('[data-act="newf"]');
  await p.fill('#list input.ren', '내 폴더');
  await p.keyboard.press('Enter');
  await p.locator('#list li.ser[data-s="다른 이야기"]').scrollIntoViewIfNeeded();
  const grip = await p.locator('#list li.ser[data-s="다른 이야기"] .handle').boundingBox();
  const target = await p.locator('#list li.fold:has-text("내 폴더") .row-btn').boundingBox();
  await p.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await p.mouse.down();
  await p.mouse.move(target.x + 60, target.y + target.height / 2, { steps: 6 });
  await p.mouse.up();
  out.dragged = await p.$eval('#list li.ser[data-s="다른 이야기"]', e => e.dataset.pf !== '__loose');
  out.folders = await p.$$eval('#list li.fold .nm', l => l.map(e => e.textContent));
  await t.shot(tag + 'edit');

  /* 정리: 옮기기 메뉴로 폴더 옮기기 · 새 폴더로 옮기기 · 화 삭제 · 작품 삭제 · 미분류 삭제 */
  const row = name => `#list li.ser[data-s="${name}"]`;
  await p.click(row('다른 이야기') + ' [data-act="movs"]');
  await t.shot(tag + 'move');
  await p.click('#moveMenu button:has-text("포케마스")');
  out.moved = await p.$eval(row('다른 이야기'), e => document.querySelector(`#list li.fold[data-f="${e.dataset.pf}"] .nm`).textContent);
  await p.click(row('다른 이야기') + ' [data-act="movs"]');
  await p.click('#moveMenu button:has-text("미분류")');
  out.movedBack = await p.$eval(row('다른 이야기'), e => e.dataset.pf);
  await p.click(row('포켓몬 마스터 1기') + ' .row-btn');
  out.epRow = await p.$eval('#list li.ep', li => ({
    title: li.querySelector('.t').offsetWidth > 40,
    trash: li.querySelector('.mini').offsetWidth < 40,
    oneLine: li.offsetHeight < 44,
    fits: document.querySelector('#list').scrollWidth <= document.querySelector('#list').clientWidth
  }));
  await t.shot(tag + 'edit_eps');
  const before = await p.$$eval('#list li.ep', l => l.length);
  await p.click('#list li.ep [data-act="delp"] >> nth=0');
  await p.click('#list li.ep [data-act="delp"] >> nth=0');
  await p.waitForFunction(n => document.querySelectorAll('#list li.ep').length === n - 1, before);
  await p.click(row('포켓몬 마스터 1기') + ' [data-act="dels"]');
  out.askDelete = await p.$eval(row('포켓몬 마스터 1기') + ' [data-act="dels"]', e => e.textContent);
  await p.click(row('포켓몬 마스터 1기') + ' [data-act="dels"]');
  await p.waitForSelector(row('포켓몬 마스터 1기'), { state: 'detached' });
  await p.click('#list li.fold.loose [data-act="dell"]');
  await p.click('#list li.fold.loose [data-act="dell"]');
  await p.waitForSelector(row('다른 이야기'), { state: 'detached' });
  out.afterDelete = await text('#count');
  await p.click('#editBtn');
  if (mobile) await p.click('#scrim', { position: { x: 380, y: 400 } });

  /* 설정: 폴더별 줄 정리 줄, 어둡게 */
  await p.click('#openSettings');
  out.fixRows = await p.$$eval('#folderFix .fix-row', l =>
    l.map(e => e.querySelector('.nm').textContent + ':' + e.querySelector('select').value + ':' + e.querySelector('input').checked)
  );
  await t.shot(tag + 'settings');
  await p.click('.seg[data-setting="theme"] [data-v="dark"]');
  out.theme = await p.evaluate(() => document.documentElement.dataset.theme);
  await p.keyboard.press('Escape');
  await t.shot(tag + 'dark');

  /* 서가로 돌아가면 「이어 읽기」 가 보이고, 다시 열면 읽던 글이 그대로 */
  await p.click('#goHome');
  out.hero = await text('#home .hero-title');
  await t.shot(tag + 'home_dark');
  await p.reload();
  await p.waitForSelector('.blk pre');
  out.afterReload = [await text('#pTitle'), await text('#count')];

  /* 장을 나누기 전에 저장한 배치(통짜 작품 하나)로 열어도 그 자리에 장들이 차례대로 선다 */
  await p.evaluate(() => {
    const old = {
      folders: [{ id: 'f1', name: '내 책장', series: ['이게 내 포켓몬 마스터님'], fix: 'auto', join: true }],
      loose: [],
      names: {},
      seeded: true
    };
    localStorage.setItem('aav:layout', JSON.stringify(old));
    localStorage.removeItem('aav:last');
  });
  await p.reload();
  await p.waitForSelector('#home .shelf');
  out.oldLayout = await p.$$eval('#home .shelf', l =>
    l.map(e => e.querySelector('.shelf-name').textContent + ':' + e.querySelectorAll('.card').length)
  );

  console.log(JSON.stringify(out, null, 1));
  console.log('errors', JSON.stringify(t.errors));
  await t.stop();
})();
