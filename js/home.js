/* 서가 첫 화면 — 이어 읽기 · 접히는 폴더 · 시리즈 카드(읽은 만큼 막대, 외전은 본편 카드에 붙는다). 글이 없으면 불러오는 법을 보여 준다 */
(function () {
  'use strict';
  const { $, esc, LS } = AAUtil;
  const { state } = AAState;

  const MASCOT = '　 ∧＿∧\n　（　・ω・）\n　（　つ旦O\n　と＿）＿）';

  const EMPTY = `<div class="welcome">
    <div class="welcome-art" aria-hidden="true">${MASCOT}</div>
    <h2>서가가 비어 있어요</h2>
    <p>TXT 보관본 폴더를 이 창에 <b>끌어다 놓으면</b> 화별로 나눠 꽂아 드려요.</p>
    <div class="row center">
      <button class="btn primary big hide-narrow" data-open="folder">${AAIcon.svg('folder')}폴더째 불러오기</button>
      <button class="btn big" data-open="files">${AAIcon.svg('file')}파일 고르기</button>
      <button class="btn big" data-open="remote">${AAIcon.svg('link')}깃허브 보관함 연결</button>
      <button class="btn big" data-open="paste">${AAIcon.svg('paste')}붙여넣기</button>
    </div>
    <ul class="welcome-notes">
      <li>다른 기기에 넣어 둔 글은 여기서 바로 보이지 않아요. 깃허브 보관함에 연결하면 같은 서가가 떠요.</li>
      <li>「====== / 제목 / 원문: 주소 / ======」 머리말이 있는 TXT 는 화별로 저절로 나눠요.</li>
      <li>Ctrl+S 로 저장한 게시물 .html 이나, 복사한 본문을 Ctrl+V 로 붙여넣어도 돼요.</li>
      <li>불러온 글은 이 브라우저 안에만 저장돼요. AA 글꼴은 열람기에 들어 있어서 따로 깔 것이 없어요.</li>
    </ul>
  </div>`;

  function readCount(eps) {
    return eps.filter(p => state.read[p.id]).length;
  }

  /* 그 시리즈에서 이어 읽을 화: 읽던 화가 있으면 그 화, 없으면 안 읽은 첫 화, 다 읽었으면 첫 화 */
  function resumeTarget(eps, lastId) {
    return eps.find(p => p.id === lastId) || eps.find(p => !state.read[p.id]) || eps[0];
  }

  function bar(done, total) {
    const pct = total ? Math.round((done / total) * 100) : 0;
    return `<span class="bar" role="img" aria-label="${pct}% 읽음"><span style="width:${pct}%"></span></span>`;
  }

  /* 「1기 외전및기타」 처럼 본편에 딸린 작품은 본편 카드 아래에 작은 단추로 붙인다(12-25: 카드가 두 배로 늘어 서가가 어수선했다) */
  const SIDE_TAIL = /[\s_]*외전\s*(및|·|,)?\s*기타$|[\s_]*외전$/;

  /* [{main, side}] — side 는 딸린 작품(없으면 null). 본편이 같은 폴더에 없으면 따로 선다 */
  function groupSides(seriesList) {
    const byName = new Map(seriesList.map(s => [AAShelf.seriesName(s.key), s]));
    const sideOf = new Map();
    for (const s of seriesList) {
      const name = AAShelf.seriesName(s.key);
      const main = SIDE_TAIL.test(name) && byName.get(name.replace(SIDE_TAIL, ''));
      if (main && main !== s) sideOf.set(main, s);
    }
    const sides = new Set(sideOf.values());
    return seriesList.filter(s => !sides.has(s)).map(main => ({ main, side: sideOf.get(main) || null }));
  }

  function sideButton(side, lastId) {
    if (!side) return '';
    const done = readCount(side.eps);
    const target = resumeTarget(side.eps, lastId);
    const count = done ? `${done} / ${side.eps.length}화` : `${side.eps.length}화`;
    return `<button class="card-side" data-id="${esc(target.id)}"><span>외전 · 기타</span><small>${count}</small>${AAIcon.svg('right')}</button>`;
  }

  /* 카드 표지의 글자: 장 · 기로 나뉜 작품은 그 차례, 아니면 이름 첫 글자(같은 글자가 줄줄이 겹치지 않게) */
  function coverMark(key, name) {
    const order = /(\d+)장$/.exec(key) || /(\d+)기$/.exec(name);
    return order ? order[1] : [...name.replace(/^[\s[(「『]+/, '')][0] || '?';
  }

  function seriesCard({ main, side }, lastId) {
    const total = main.eps.length;
    const done = readCount(main.eps);
    const target = resumeTarget(main.eps, lastId);
    const fresh = done === 0 && target === main.eps[0];
    const label = done === total ? '다시 읽기' : fresh ? '읽기 시작' : '이어 읽기';
    const next = fresh || done === total ? '' : `<span class="next">${esc(AAShelf.shortTitle(target.title))}</span>`;
    const state = done === total ? ' done' : done ? ' going' : '';
    const name = AAShelf.seriesName(main.key);
    const mark = done === total ? AAIcon.svg('check') : esc(coverMark(main.key, name));
    return `<div class="card${state}">
      <button class="card-main" data-id="${esc(target.id)}">
        <span class="card-cover" aria-hidden="true">${mark}</span>
        <span class="card-name">${esc(name)}</span>
        <span class="card-meta"><span>${total.toLocaleString()}화</span>${done ? `<b>${done === total ? '다 읽음' : done.toLocaleString() + '화 읽음'}</b>` : ''}</span>
        ${bar(done, total)}
        <span class="card-foot"><span class="go">${label}</span>${next}</span>
      </button>
      ${sideButton(side, lastId)}
    </div>`;
  }

  /* 폴더마다 책등 색을 달리한다(색상 각도) */
  const HUES = [158, 215, 28, 268, 340, 190, 95];
  const closed = LS.get('homeClosed', {});

  /* 12-25: 작품이 한둘뿐인 폴더는 한 줄을 다 차지하지 않고 옆으로 나란히 선다(화면이 휑해서).
   * 12-25 망령 「접어놓을 수 있게」: 폴더 이름 줄을 누르면 접힌다(접은 것은 aav:homeClosed 에 기억) */
  function shelfHtml(id, name, seriesList, lastId, at) {
    if (!seriesList.length) return '';
    const eps = seriesList.flatMap(s => s.eps);
    const done = readCount(eps);
    const groups = groupSides(seriesList);
    const open = !closed[id];
    const width = open && groups.length <= 3 ? ' few' : '';
    const read = done ? ` · ${done.toLocaleString()}화 읽음` : '';
    const head = `<h2><button class="shelf-head" data-shelf="${esc(id)}" aria-expanded="${open}">${AAIcon.svg('right')}<span class="shelf-name">${esc(name)}</span><small>${seriesList.length}작품 · ${eps.length.toLocaleString()}화${read}</small>${bar(done, eps.length)}</button></h2>`;
    const cards = open ? `<div class="cards">${groups.map(g => seriesCard(g, lastId)).join('')}</div>` : '';
    return `<section class="shelf${width}${open ? '' : ' closed'}" style="--hue:${HUES[at % HUES.length]}">${head}${cards}</section>`;
  }

  /* 맨 위의 「이어 읽기」: 마지막으로 보던 화. 아직 읽은 게 없으면 서가의 첫 화를 권한다 */
  function heroHtml(last, first) {
    const p = last || first;
    const series = AAShelf.seriesOf(p);
    const at = series.eps.indexOf(p) + 1;
    const where = `${esc(AAShelf.seriesName(series.key))} · ${at} / ${series.eps.length}`;
    return `<button class="hero" data-id="${esc(p.id)}" data-keep="1">
      <span class="hero-label">${last ? '이어 읽기' : '읽기 시작'}</span>
      <span class="hero-title">${esc(p.title)}</span>
      <span class="hero-meta">${where}</span>
      ${bar(readCount(series.eps), series.eps.length)}
      <span class="hero-go">${AAIcon.svg('right')}</span>
    </button>`;
  }

  /* 12-25 망령 「이 휑한건 뭐야」: 이어 읽기 옆에 서가 전체의 숫자를 둔다 */
  function summaryHtml(tree) {
    const all = [...tree.folders.flatMap(f => f.series), ...tree.loose];
    const eps = all.flatMap(s => s.eps);
    const done = readCount(eps);
    const pct = eps.length ? Math.floor((done / eps.length) * 100) : 0;
    const who = AASync.who();
    const stat = (value, label) => `<span class="stat"><b>${value}</b><small>${label}</small></span>`;
    return `<div class="summary">
      <pre class="summary-art" aria-hidden="true">${MASCOT}</pre>
      <div class="stats">${stat(all.length.toLocaleString(), '작품')}${stat(eps.length.toLocaleString(), '화')}${stat(done.toLocaleString(), '읽은 화')}</div>
      <div class="summary-bar">${bar(done, eps.length)}<small>${pct}%</small></div>
      <button class="summary-sync" data-open="sync">${AAIcon.svg(who ? 'check' : 'devices')}${who ? `${esc(who)} 계정으로 이어 읽는 중` : '다른 기기와 이어 읽기'}</button>
    </div>`;
  }

  const FOOT = `<p class="home-foot">${AAIcon.svg('upload')}TXT 폴더를 이 창에 끌어다 놓으면 서가에 더 꽂아 드려요. <kbd>/</kbd> 로 검색해요.</p>`;

  function render() {
    const home = $('#home');
    if (!state.posts.length) {
      home.innerHTML = EMPTY;
      return;
    }
    const tree = AAShelf.buildTree();
    const lastId = LS.get('last', null);
    let html = `<div class="home-top">${heroHtml(AAState.find(lastId), AAShelf.order()[0])}${summaryHtml(tree)}</div>`;
    tree.folders.forEach(({ folder, series }, at) => {
      html += shelfHtml(folder.id, folder.name, series, lastId, at);
    });
    html += shelfHtml(AAShelf.LOOSE, '미분류', tree.loose, lastId, tree.folders.length);
    home.innerHTML = html + FOOT;
  }

  /* 서가 첫 화면으로 */
  function show() {
    $('#app').dataset.view = 'home';
    $('#reader').hidden = true;
    $('#home').hidden = false;
    $('#crumb').textContent = '';
    $('#readbarFill').style.width = '0';
    render();
    $('#main').scrollTop = 0;
  }

  function toggleShelf(id) {
    if (closed[id]) delete closed[id];
    else closed[id] = 1;
    LS.set('homeClosed', closed);
    render();
  }

  function onClick(e) {
    const head = e.target.closest('button[data-shelf]');
    if (head) return toggleShelf(head.dataset.shelf);
    const btn = e.target.closest('button[data-id]');
    if (btn) AAReader.open(btn.dataset.id, true);
    return undefined;
  }

  window.AAHome = { show, render, onClick, isShown: () => $('#app').dataset.view === 'home' };
})();
