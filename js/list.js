/* 왼쪽 목록 — 폴더 → 시리즈 → 화 나무(폴더별), 한 줄 목록(제목순 · 불러온 순), 본문 검색 결과. 정리 모드에서는 폴더 만들기 · 이름 바꾸기(옮기기 · 삭제는 organize.js) */
(function () {
  'use strict';
  const { $, esc, LS, toast, armed } = AAUtil;
  const { state } = AAState;
  const S = state.settings;
  const LOOSE = AAShelf.LOOSE;

  /* 접어 둔 폴더와 펼쳐 둔 시리즈(폴더는 처음에 펼쳐져 있고, 시리즈는 접혀 있다) */
  const closedFolders = LS.get('foldClosed', {});
  const openSeries = LS.get('serOpen', {});
  let editMode = false;
  /* 정리 모드에서 펼친 시리즈(끌어 옮기기 쉽게 정리 모드는 모두 접힌 채로 시작한다) */
  let editOpen = {};
  /* 본문 검색 결과: {q, hits: [{post, line}]} */
  let deep = null;

  function matches(p, q) {
    return !q || p.title.toLowerCase().includes(q) || (p.source || '').toLowerCase().includes(q);
  }

  function tags(p) {
    const sample = p.sample ? '<span class="tag">예시</span>' : '';
    const fixed = AAReader.repairOn(p) ? '<span class="tag fix" title="줄 정리해서 보여 줘요">정리</span>' : '';
    return sample + fixed;
  }

  /* 정리 모드에서 줄 끝에 붙는 작은 단추 */
  function mini(act, attr, id, icon, title) {
    return `<button class="mini" data-act="${act}" data-${attr}="${esc(id)}" title="${title}" aria-label="${title}">${AAIcon.svg(icon)}</button>`;
  }

  /* 화 한 줄: 읽음 표시 · 제목 · 꼬리표 · 줄 수. extra(출처 · 검색에 걸린 줄)가 있으면 둘째 줄에 */
  function episodeRow(p, extra) {
    const read = !!state.read[p.id];
    const cls = [p.id === state.current ? 'on' : '', read ? 'read' : ''].join(' ').trim();
    const dot = `<span class="dot" title="${read ? '읽음' : '안 읽음'}">${read ? AAIcon.svg('check') : ''}</span>`;
    const tail = extra ? `<span class="x">${esc(extra)}</span>` : '';
    const del = editMode ? mini('delp', 'p', p.id, 'trash', '이 화 삭제') : '';
    return `<li class="ep"><button data-id="${esc(p.id)}" class="${cls}">${dot}<span class="t">${esc(AAShelf.shortTitle(p.title))}</span>${tags(p)}<span class="n">${(p.lines || 0).toLocaleString()}줄</span>${tail}</button>${del}</li>`;
  }

  function handle(kind, id) {
    return editMode ? `<span class="handle" data-drag="${kind}:${esc(id)}" title="끌어서 옮기기" aria-hidden="true">⠿</span>` : '';
  }

  /* 시리즈 줄 끝의 「읽은 수/전체」 와 그만큼 찬 막대 */
  function progress(eps) {
    const read = eps.filter(p => state.read[p.id]).length;
    const pct = eps.length ? Math.round((read / eps.length) * 100) : 0;
    const text = read ? `${read.toLocaleString()}/${eps.length.toLocaleString()}` : eps.length.toLocaleString();
    return `<span class="cnt${read === eps.length ? ' done' : ''}">${text}<span class="bar"><span style="width:${pct}%"></span></span></span>`;
  }

  function seriesRow(series, eps, folderId, open) {
    const key = esc(series.key);
    const k = series.key;
    const rename = editMode
      ? mini('movs', 'k', k, 'folder', '다른 폴더로 옮기기') +
        mini('rens', 'k', k, 'edit', '이름 바꾸기') +
        mini('dels', 'k', k, 'trash', '이 작품 삭제')
      : '';
    return `<li class="ser${open ? ' open' : ''}" data-s="${key}" data-pf="${esc(folderId)}">${handle('s', series.key)}<button class="row-btn" data-ser="${key}" aria-expanded="${open}">${AAIcon.svg('right')}<span class="nm">${esc(AAShelf.seriesName(series.key))}</span>${progress(eps)}</button>${rename}</li>`;
  }

  /* 한 폴더 안의 시리즈 줄들. 검색 중이면 걸린 화만, 펼친 채로 */
  function seriesRows(list, folderId, q) {
    let html = '';
    let count = 0;
    for (const series of list) {
      const eps = q ? series.eps.filter(p => matches(p, q)) : series.eps;
      if (q && !eps.length) continue;
      count += eps.length;
      const open = !!q || !!(editMode ? editOpen : openSeries)[series.key];
      html += seriesRow(series, eps, folderId, open);
      if (open) html += eps.map(p => episodeRow(p)).join('');
    }
    return { html, count };
  }

  function folderRow(id, name, total, open, loose) {
    const fid = esc(id);
    let tools = '';
    if (editMode && loose) tools = total ? mini('dell', 'f', id, 'trash', '미분류의 글 모두 삭제') : '';
    else if (editMode) tools = mini('renf', 'f', id, 'edit', '이름 바꾸기') + mini('delf', 'f', id, 'trash', '폴더만 지우기 (안의 글은 미분류로)');
    return `<li class="fold${loose ? ' loose' : ''}${open ? ' open' : ''}" data-f="${fid}">${loose ? '' : handle('f', id)}<button class="row-btn" data-fold="${fid}" aria-expanded="${open}">${AAIcon.svg('right')}<span class="nm">${esc(name)}</span><span class="cnt">${total.toLocaleString()}</span></button>${tools}</li>`;
  }

  const EDIT_BAR = `<li class="edit-bar"><button class="btn small" data-act="newf">+ 새 폴더</button><span class="note">작품 줄의 ${AAIcon.svg('folder')} 로 폴더를 옮기고 ${AAIcon.svg('trash')} 로 지워요. 작품을 누르면 화가 펼쳐져서 한 화씩 지울 수 있어요. ⠿ 를 끌면 차례가 바뀌어요.</span></li>`;
  const EMPTY_FOLDER = '<li class="note empty-f">아직 불러온 글이 없어요. 「폴더 불러오기」 로 TXT 폴더를 넣어 주세요.</li>';

  function totalOf(seriesList) {
    return seriesList.reduce((sum, s) => sum + s.eps.length, 0);
  }

  function treeHtml(q) {
    const tree = AAShelf.buildTree();
    let html = editMode ? EDIT_BAR : '';
    let count = 0;
    for (const { folder, series } of tree.folders) {
      const rows = seriesRows(series, folder.id, q);
      if (q && !rows.count) continue;
      count += rows.count;
      const open = !!q || !closedFolders[folder.id];
      html += folderRow(folder.id, folder.name, totalOf(series), open, false);
      if (open) html += rows.html || (series.length || q ? '' : EMPTY_FOLDER);
    }
    const rows = seriesRows(tree.loose, LOOSE, q);
    if (rows.html || (editMode && tree.folders.length)) {
      count += rows.count;
      const open = !!q || !closedFolders[LOOSE];
      html += folderRow(LOOSE, '미분류', totalOf(tree.loose), open, true);
      if (open) html += rows.html;
    }
    return { html, count };
  }

  function flatHtml(q) {
    const list = AAShelf.order().filter(p => matches(p, q));
    return { html: list.map(p => episodeRow(p, AAShelf.shortSource(p.source))).join(''), count: list.length };
  }

  function deepHtml() {
    const head = `<li class="grp">본문에 「${esc(deep.q)}」 가 있는 글 ${deep.hits.length.toLocaleString()}편</li>`;
    return { html: head + deep.hits.map(h => episodeRow(h.post, h.line)).join(''), count: deep.hits.length };
  }

  function deepButton(q) {
    return q && !deep
      ? `<li class="deep"><button class="btn small" data-act="deep">${AAIcon.svg('search')}본문에서 「${esc(q)}」 찾기</button></li>`
      : '';
  }

  function render() {
    const q = state.query.trim().toLowerCase();
    const tree = S.sort === 'orig';
    let out;
    if (deep) out = deepHtml();
    else out = tree ? treeHtml(q) : flatHtml(q);
    const total = state.posts.length;
    $('#editBtn').hidden = !tree || !!deep;
    $('#count').textContent = total.toLocaleString() + '편' + (q ? ` · ${out.count.toLocaleString()}편 일치` : '');
    $('#list').classList.toggle('editing', editMode && tree);
    const none = total ? '<li class="note pad">일치하는 제목이 없어요.</li>' : '';
    $('#list').innerHTML = (out.html || none) + deepButton(q);
  }

  /* 글이 늘거나 줄었을 때: 차례 · 줄임 제목을 다시 셈하고 그린다 */
  function refresh() {
    AAShelf.invalidate();
    AAShelf.computePrefix();
    render();
    markActive();
    if (AAHome.isShown()) AAHome.render();
  }

  /* 지금 글이 든 폴더와 시리즈를 펼쳐서 목록에서 보이게 한다 */
  function reveal(id) {
    const p = AAState.find(id);
    if (!p || S.sort !== 'orig' || editMode || deep) return;
    const key = AAShelf.seriesKey(p);
    const folder = AAShelf.folderOf(key);
    const folderId = folder ? folder.id : LOOSE;
    if (!closedFolders[folderId] && openSeries[key]) return;
    delete closedFolders[folderId];
    openSeries[key] = true;
    LS.set('foldClosed', closedFolders);
    LS.set('serOpen', openSeries);
    render();
  }

  function markActive() {
    const list = $('#list');
    list.querySelectorAll('button.on').forEach(b => b.classList.remove('on'));
    const btn = list.querySelector(`button[data-id="${CSS.escape(state.current || '')}"]`);
    if (!btn) return;
    btn.classList.add('on');
    btn.scrollIntoView({ block: 'nearest' });
  }

  function toggleOpen(map, key, storageKey) {
    if (map[key]) delete map[key];
    else map[key] = true;
    LS.set(storageKey, map);
    render();
    markActive();
  }

  function toggleEditOpen(key) {
    editOpen[key] = !editOpen[key];
    render();
    markActive();
  }

  /* 줄 단추 자리에 입력 칸을 놓는다(단추 안에 두면 띄어쓰기가 단추를 눌러 버린다). Enter · 다른 곳 누르기 = 저장, Esc = 취소 */
  function inlineRename(li, current, commit) {
    const rowBtn = li.querySelector('.row-btn');
    if (!rowBtn) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'ren';
    input.value = current;
    rowBtn.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = ok => {
      if (done) return;
      done = true;
      if (ok) commit(input.value.trim());
      render();
      markActive();
    };
    input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('click', e => e.stopPropagation());
    input.addEventListener('blur', () => finish(true));
  }

  function newFolder() {
    const folder = AAShelf.createFolder();
    render();
    renameFolderRow(folder.id);
  }

  function renameFolderRow(id) {
    const folder = AAShelf.folderById(id);
    const li = $('#list').querySelector(`li.fold[data-f="${CSS.escape(id)}"]`);
    if (!folder || !li) return;
    inlineRename(li, folder.name, name => {
      if (!name) return;
      folder.name = name;
      AAShelf.save();
    });
  }

  function deleteFolder(btn) {
    armed(btn, '지울까요?', () => {
      const folder = AAShelf.removeFolder(btn.dataset.f);
      render();
      markActive();
      if (folder) toast(`「${folder.name}」 폴더를 지웠어요. 안에 있던 글은 미분류로 옮겼어요.`);
    });
  }

  /* 제목이 아니라 본문에서 찾는다. 서가 전체를 읽으므로 글이 많으면 잠깐 걸린다 */
  async function searchBodies() {
    const q = state.query.trim();
    if (!q) return;
    toast('본문을 살펴보는 중…', null, null, true);
    const hits = await AASearch.find(q, AAShelf.order());
    deep = { q, hits };
    render();
    markActive();
    toast(hits.length ? `본문에서 ${hits.length.toLocaleString()}편 찾았어요` : '본문에 그 말이 든 글이 없어요');
  }

  const ACTIONS = {
    newf: newFolder,
    renf: btn => renameFolderRow(btn.dataset.f),
    movs: AAOrganize.openMove,
    dels: AAOrganize.deleteSeries,
    delp: AAOrganize.deleteEpisode,
    dell: AAOrganize.deleteLoose,
    rens: btn => inlineRename(btn.closest('li'), AAShelf.seriesName(btn.dataset.k), name => AAShelf.renameSeries(btn.dataset.k, name)),
    delf: deleteFolder,
    deep: searchBodies
  };

  function onClick(e) {
    const act = e.target.closest('button[data-act]');
    if (act) return ACTIONS[act.dataset.act](act);
    const fold = e.target.closest('button[data-fold]');
    if (fold) return toggleOpen(closedFolders, fold.dataset.fold, 'foldClosed');
    const ser = e.target.closest('button[data-ser]');
    if (ser) return editMode ? toggleEditOpen(ser.dataset.ser) : toggleOpen(openSeries, ser.dataset.ser, 'serOpen');
    const ep = e.target.closest('button[data-id]');
    if (ep) AAReader.open(ep.dataset.id, true);
    return undefined;
  }

  function setQuery(q) {
    state.query = q;
    deep = null;
    render();
    markActive();
  }

  function toggleEdit() {
    editMode = !editMode;
    editOpen = {};
    $('#editBtn').setAttribute('aria-pressed', String(editMode));
    $('#editBtn').lastElementChild.textContent = editMode ? '정리 끝' : '정리';
    render();
    markActive();
  }

  /* 끌어 놓은 뒤 폴더가 접혀 있으면 펼친다 */
  function openFolder(id) {
    if (!closedFolders[id]) return;
    delete closedFolders[id];
    LS.set('foldClosed', closedFolders);
  }

  window.AAList = {
    render,
    refresh,
    reveal,
    markActive,
    onClick,
    setQuery,
    toggleEdit,
    openFolder,
    renameFolderRow,
    searchBodies,
    isEditing: () => editMode
  };
})();
