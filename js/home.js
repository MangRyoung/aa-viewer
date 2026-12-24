/* 서가 첫 화면 — 이어 읽기 · 폴더별 시리즈 카드(읽은 만큼 막대). 글이 없으면 불러오는 법을 보여 준다 */
(function () {
  'use strict';
  const { $, esc, LS } = AAUtil;
  const { state } = AAState;

  const EMPTY = `<div class="welcome">
    <div class="welcome-art" aria-hidden="true">　 ∧＿∧\n　（　・ω・）\n　（　つ旦O\n　と＿）＿）</div>
    <h2>서가가 비어 있어요</h2>
    <p>TXT 보관본 폴더를 이 창에 <b>끌어다 놓으면</b> 화별로 나눠 꽂아 드려요.</p>
    <div class="row center">
      <button class="btn primary big hide-narrow" data-open="folder">${AAIcon.svg('folder')}폴더째 불러오기</button>
      <button class="btn big" data-open="files">${AAIcon.svg('file')}파일 고르기</button>
      <button class="btn big" data-open="pack">${AAIcon.svg('book')}서가 묶음 열기</button>
      <button class="btn big" data-open="paste">${AAIcon.svg('paste')}붙여넣기</button>
    </div>
    <ul class="welcome-notes">
      <li>다른 기기에 넣어 둔 글은 여기서 바로 보이지 않아요. 그 기기의 설정에서 「서가 통째로 묶기」 를 누르고, 그 파일을 옮겨 와서 열어 주세요.</li>
      <li>「====== / 제목 / 원문: 주소 / ======」 머리말이 있는 TXT 는 화별로 저절로 나눠요.</li>
      <li>Ctrl+S 로 저장한 게시물 .html 이나, 복사한 본문을 Ctrl+V 로 붙여넣어도 돼요.</li>
      <li>글은 이 브라우저 안에만 저장돼요. AA 글꼴은 열람기에 들어 있어서 따로 깔 것이 없어요.</li>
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

  function seriesCard(series, lastId) {
    const total = series.eps.length;
    const done = readCount(series.eps);
    const target = resumeTarget(series.eps, lastId);
    const fresh = done === 0 && target === series.eps[0];
    const label = done === total ? '다시 읽기' : fresh ? '읽기 시작' : '이어 읽기';
    const next = fresh || done === total ? '' : `<span class="next">${esc(AAShelf.shortTitle(target.title))}</span>`;
    return `<button class="card${done === total ? ' done' : ''}" data-id="${esc(target.id)}">
      <span class="card-name">${esc(AAShelf.seriesName(series.key))}</span>
      <span class="card-meta">${total.toLocaleString()}화${done ? ` · ${done.toLocaleString()}화 읽음` : ''}</span>
      ${bar(done, total)}
      <span class="card-foot"><span class="go">${label}</span>${next}</span>
    </button>`;
  }

  /* 12-25: 작품이 한둘뿐인 폴더는 한 줄을 다 차지하지 않고 옆으로 나란히 선다(화면이 휑해서) */
  function shelfHtml(name, seriesList, lastId) {
    if (!seriesList.length) return '';
    const total = seriesList.reduce((sum, s) => sum + s.eps.length, 0);
    const cards = seriesList.map(s => seriesCard(s, lastId)).join('');
    const width = seriesList.length <= 2 ? ` few${seriesList.length}` : '';
    return `<section class="shelf${width}"><h2>${esc(name)}<small>${seriesList.length}작품 · ${total.toLocaleString()}화</small></h2><div class="cards">${cards}</div></section>`;
  }

  /* 맨 위의 「이어 읽기」: 마지막으로 보던 화 */
  function heroHtml(last) {
    if (!last) return '';
    const series = AAShelf.seriesOf(last);
    const at = series.eps.indexOf(last) + 1;
    const where = `${esc(AAShelf.seriesName(series.key))} · ${at} / ${series.eps.length}`;
    return `<button class="hero" data-id="${esc(last.id)}" data-keep="1">
      <span class="hero-label">이어 읽기</span>
      <span class="hero-title">${esc(last.title)}</span>
      <span class="hero-meta">${where}</span>
      <span class="hero-go">${AAIcon.svg('right')}</span>
    </button>`;
  }

  function render() {
    const home = $('#home');
    if (!state.posts.length) {
      home.innerHTML = EMPTY;
      return;
    }
    const tree = AAShelf.buildTree();
    const lastId = LS.get('last', null);
    let html = heroHtml(AAState.find(lastId));
    for (const { folder, series } of tree.folders) html += shelfHtml(folder.name, series, lastId);
    html += shelfHtml('미분류', tree.loose, lastId);
    home.innerHTML = html;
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

  function onClick(e) {
    const btn = e.target.closest('button[data-id]');
    if (btn) AAReader.open(btn.dataset.id, true);
  }

  window.AAHome = { show, render, onClick, isShown: () => $('#app').dataset.view === 'home' };
})();
