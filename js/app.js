/* 시작과 단추 잇기 — 머리줄 · 읽기 도구 · 메뉴 · 붙여넣기 · 끌어다 놓기 · 단축키 */
(function () {
  'use strict';
  const { $, LS, toast, armed } = AAUtil;
  const { state } = AAState;
  const S = state.settings;

  const SIZE_MIN = 9;
  const SIZE_MAX = 32;
  /* 폰에서 이만큼(px) 내려 읽으면 위아래 줄을 숨기고, 조금이라도 올리면 다시 보인다 */
  const HIDE_AFTER = 24;

  function typing(target) {
    return !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
  }

  function resize(delta) {
    S.size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, S.size + delta));
    AAState.saveSettings();
    AAView.apply();
  }

  function setFit(mode) {
    toast(AAView.setFitMode(mode));
  }

  /* 서가 목록: 넓은 화면에서는 접었다 폈다(기억해 둔다), 폰에서는 왼쪽에서 밀려 나온다 */
  function toggleLibrary() {
    if (AAState.narrow.matches) {
      $('#shell').classList.toggle('open');
      return;
    }
    const closed = $('#app').classList.toggle('lib-closed');
    LS.set('libClosed', closed);
    AAView.refitIfResized();
  }

  /* 몰입 보기: 머리줄과 목록을 치우고 본문만 */
  function toggleZen() {
    const on = $('#app').classList.toggle('zen');
    if (on) toast('몰입 보기예요. Z 나 Esc 로 돌아와요.');
    AAView.refitIfResized();
  }

  function openPaste(text, title) {
    AAMenu.closeAll();
    AAMenu.showModal('#paste', true);
    $('#pasteText').value = text || '';
    $('#pasteTitle').value = title || '';
    $('#pasteTitle').focus();
  }

  function pastedTitle() {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    return `붙여넣은 글 ${now.getMonth() + 1}/${now.getDate()} ${time}`;
  }

  function addPasted() {
    const text = AAText.trimBlank(AAText.normalize($('#pasteText').value));
    if (!text.trim()) {
      toast('붙여넣은 본문이 비어 있어요.');
      return;
    }
    AAMenu.showModal('#paste', false);
    AALibrary.addPasted($('#pasteTitle').value.trim() || pastedTitle(), text);
  }

  /* 화면 아무 곳에서 Ctrl+V → 붙여넣기 창을 채워서 연다 */
  function onPaste(e) {
    if (typing(e.target) || !e.clipboardData) return;
    e.preventDefault();
    const got = AAImport.fromClipboard(e.clipboardData);
    if (got.text) openPaste(got.text, got.title);
  }

  /* 붙여넣기 창 안에서도 HTML 이면 줄바꿈을 살려 넣는다 */
  function onPasteInBox(e) {
    if (!e.clipboardData || !e.clipboardData.getData('text/html')) return;
    e.preventDefault();
    const got = AAImport.fromClipboard(e.clipboardData);
    const box = e.target;
    box.setRangeText(got.text, box.selectionStart, box.selectionEnd, 'end');
    if (!$('#pasteTitle').value) $('#pasteTitle').value = got.title;
  }

  function bindPaste() {
    $('#pasteAdd').onclick = addPasted;
    $('#pasteText').addEventListener('paste', onPasteInBox);
    document.addEventListener('paste', onPaste);
  }

  /* 파일 · 폴더를 창에 끌어다 놓기 */
  function bindDrop() {
    const overlay = $('#drop');
    let depth = 0;
    window.addEventListener('dragenter', e => {
      if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
      depth++;
      overlay.hidden = false;
    });
    window.addEventListener('dragleave', () => {
      depth = Math.max(0, depth - 1);
      overlay.hidden = depth > 0 ? overlay.hidden : true;
    });
    window.addEventListener('dragover', e => e.preventDefault());
    window.addEventListener('drop', async e => {
      e.preventDefault();
      depth = 0;
      overlay.hidden = true;
      if (!e.dataTransfer) return;
      AALibrary.importFiles(await AAImport.droppedFiles(e.dataTransfer));
    });
  }

  /* 불러오기 단추는 메뉴와 빈 서가에 여럿 있다: data-open = folder · files · remote · sync · pack · paste */
  const OPENERS = {
    folder: () => $('#dirIn').click(),
    files: () => $('#fileIn').click(),
    remote: () => AASettings.openAt('#remoteHead'),
    sync: () => AASettings.openAt('#syncHead'),
    pack: () => $('#packIn').click(),
    paste: () => openPaste('', '')
  };

  function bindImport() {
    const take = e => {
      AALibrary.importFiles(e.target.files);
      e.target.value = '';
    };
    document.addEventListener('click', e => {
      const btn = e.target.closest('[data-open]');
      if (!btn) return;
      AAMenu.closeMenu();
      OPENERS[btn.dataset.open]();
    });
    $('#importBtn').onclick = e => AAMenu.toggleMenu($('#importMenu'), e.currentTarget);
    $('#fileIn').onchange = take;
    $('#dirIn').onchange = take;
    $('#packIn').onchange = e => {
      if (e.target.files[0]) AALibrary.importPack(e.target.files[0]);
      e.target.value = '';
    };
    $('#packOut').onclick = AALibrary.exportPack;
    $('#clearAll').onclick = e => armed(e.currentTarget, `한 번 더 누르면 ${state.posts.length.toLocaleString()}편 삭제`, AALibrary.clearAll);
  }

  function bindList() {
    let timer = 0;
    $('#list').onclick = AAList.onClick;
    $('#home').onclick = AAHome.onClick;
    $('#editBtn').onclick = AAList.toggleEdit;
    $('#q').oninput = e => {
      clearTimeout(timer);
      timer = setTimeout(() => AAList.setQuery(e.target.value), 120);
    };
    $('#q').onkeydown = e => {
      if (e.key === 'Enter') AAList.searchBodies();
    };
    $('#sortSel').value = S.sort;
    $('#sortSel').onchange = e => {
      S.sort = e.target.value;
      AAState.saveSettings();
      AAShelf.invalidate();
      AAList.render();
      if (state.current) AAReader.open(state.current, true);
    };
    $('#libToggle').onclick = $('#mList').onclick = toggleLibrary;
    $('#scrim').onclick = () => $('#shell').classList.remove('open');
    $('#goHome').onclick = AAHome.show;
    AADrag.bind();
  }

  /* 더 보기 메뉴의 항목(data-more) */
  const MORE = {
    repair: () => AAReader.toggleRepair(),
    join: () => AAReader.toggleJoin(),
    read: () => AAReader.toggleRead(),
    copy: () => AAReader.copy(),
    source: () => AAReader.openSource(),
    top: () => $('#main').scrollTo({ top: 0, behavior: 'smooth' }),
    remove: () => AAReader.remove()
  };

  function onBodyClick(e) {
    if (e.target.closest('a') || String(window.getSelection())) return;
    const block = e.target.closest('.blk');
    if (block) AAView.toggleZoom(block);
  }

  /* 이전 · 다음 단추는 도구 줄 · 폰 아래 줄 · 화 끝 카드에 있다(data-step). 마지막 글의 카드는 서가로(data-home) */
  function onStepClick(e) {
    const step = e.target.closest('[data-step]');
    if (step) AAReader.step(Number(step.dataset.step));
    else if (e.target.closest('[data-home]')) AAHome.show();
  }

  /* 내려 읽는 동안 폰의 위아래 줄을 숨긴다 */
  function watchScroll() {
    const main = $('#main');
    let last = 0;
    let timer = 0;
    main.addEventListener(
      'scroll',
      () => {
        const top = main.scrollTop;
        if (Math.abs(top - last) > HIDE_AFTER || top < HIDE_AFTER) {
          $('#app').classList.toggle('bars-away', top > last && top > 120);
          last = top;
        }
        AAReader.showProgress();
        clearTimeout(timer);
        timer = setTimeout(AAReader.onScroll, 250);
      },
      { passive: true }
    );
  }

  function bindReader() {
    document.addEventListener('click', onStepClick);
    $('#sizeDown').onclick = () => resize(-1);
    $('#sizeUp').onclick = () => resize(1);
    $('#fitSeg').onclick = e => {
      const btn = e.target.closest('button[data-fit]');
      if (btn) setFit(btn.dataset.fit);
    };
    $('#moreBtn').onclick = $('#mMore').onclick = e => AAMenu.toggleMenu($('#moreMenu'), e.currentTarget);
    $('#moveMenu').onclick = AAOrganize.onMoveClick;
    $('#moreMenu').onclick = e => {
      const item = e.target.closest('[data-more]');
      if (!item || item.disabled) return;
      AAMenu.closeMenu();
      MORE[item.dataset.more]();
    };
    $('#zenBtn').onclick = toggleZen;
    $('#wrap').addEventListener('click', onBodyClick);
    AAPinch.bind();
    watchScroll();
    new ResizeObserver(() => requestAnimationFrame(AAView.refitIfResized)).observe($('#sheet'));
  }

  function escape() {
    if (AAMenu.isOpen() || document.querySelector('.overlay:not([hidden])')) AAMenu.closeAll();
    else if ($('#shell').classList.contains('open')) $('#shell').classList.remove('open');
    else $('#app').classList.remove('zen');
  }

  function focusSearch() {
    if (AAState.narrow.matches) $('#shell').classList.add('open');
    else $('#app').classList.remove('lib-closed', 'zen');
    $('#q').focus();
  }

  /* 어디서나 되는 단축키와, 글을 읽는 중에만 되는 단축키 */
  const GLOBAL_KEYS = {
    l: toggleLibrary,
    '/': focusSearch
  };
  const READ_KEYS = {
    ' ': () => $('#main').scrollBy({ top: $('#main').clientHeight * 0.9, behavior: 'smooth' }),
    ArrowRight: () => AAReader.step(1),
    j: () => AAReader.step(1),
    ArrowLeft: () => AAReader.step(-1),
    k: () => AAReader.step(-1),
    '+': () => resize(1),
    '=': () => resize(1),
    '-': () => resize(-1),
    _: () => resize(-1),
    f: () => setFit(),
    r: AAReader.toggleRepair,
    m: AAReader.toggleRead,
    z: toggleZen
  };

  function onKey(e) {
    if (e.key === 'Escape') {
      escape();
      return;
    }
    if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const run = GLOBAL_KEYS[key] || (AAHome.isShown() ? null : READ_KEYS[key]);
    if (!run) return;
    run();
    e.preventDefault();
  }

  /* 한 번 열어 둔 뒤에는 인터넷이 없어도 열리게 한다(file:// 로 열었을 때는 건너뛴다) */
  function registerOffline() {
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
  }

  async function boot() {
    AAIcon.fill();
    AAMenu.bind();
    AASettings.bind();
    bindImport();
    bindList();
    bindReader();
    bindPaste();
    bindDrop();
    document.addEventListener('keydown', onKey);
    $('#app').classList.toggle('lib-closed', LS.get('libClosed', false));
    await AASettings.restoreFont();
    AAView.apply();
    await AALibrary.load();
    AAList.refresh();
    const last = AAState.find(LS.get('last', null));
    if (last) AAReader.open(last.id, true);
    else AAHome.show();
    AAView.watchFonts();
    if (!AAStore.isPersistent()) toast('이 브라우저에서는 저장이 막혀 있어서, 불러온 글은 창을 닫으면 사라져요.');
    registerOffline();
    AALibrary.syncRemote();
    AASync.start();
  }

  boot();
})();
