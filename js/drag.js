/* 정리 모드의 끌어 옮기기 — 손잡이(⠿)만 잡힌다. pointer 이벤트라 마우스와 손가락 둘 다 된다 */
(function () {
  'use strict';
  const { $ } = AAUtil;
  const LOOSE = AAShelf.LOOSE;
  const EDGE = 40;

  /* 끄는 중인 것: {type: 'f'|'s', id, li, x, y, target, pointerId, raf} */
  let drag = null;

  function listEl() {
    return $('#list');
  }

  function folderRowOf(li) {
    if (li.classList.contains('fold')) return li;
    return listEl().querySelector(`li.fold[data-f="${CSS.escape(li.dataset.pf || '')}"]`);
  }

  /* 손가락 아래의 줄과 놓일 자리(before · after · into). 폴더는 폴더끼리만, 시리즈는 시리즈 사이나 폴더 안으로 */
  function targetAt(x, y) {
    const el = document.elementFromPoint(x, y);
    const li = el && el.closest('#list li.fold, #list li.ser');
    if (!li || li === drag.li) return null;
    const rect = li.getBoundingClientRect();
    const upper = y < rect.top + rect.height / 2;
    if (drag.type === 's') {
      if (li.classList.contains('fold')) return { li, pos: 'into' };
      return { li, pos: upper ? 'before' : 'after' };
    }
    const folderLi = folderRowOf(li);
    if (!folderLi || folderLi === drag.li) return null;
    if (folderLi.dataset.f === LOOSE) return { li: folderLi, pos: 'before' };
    return { li: folderLi, pos: li === folderLi && upper ? 'before' : 'after' };
  }

  function clearMarks() {
    listEl()
      .querySelectorAll('.drop-before,.drop-after,.drop-into')
      .forEach(e => e.classList.remove('drop-before', 'drop-after', 'drop-into'));
  }

  function retarget() {
    drag.target = targetAt(drag.x, drag.y);
    clearMarks();
    if (drag.target) drag.target.li.classList.add('drop-' + drag.target.pos);
  }

  /* 목록 위아래 끝에 대면 저절로 밀린다 */
  function autoScroll() {
    if (!drag) return;
    const list = listEl();
    const rect = list.getBoundingClientRect();
    let delta = 0;
    if (drag.y < rect.top + EDGE) delta = -Math.ceil((rect.top + EDGE - drag.y) / 4);
    else if (drag.y > rect.bottom - EDGE) delta = Math.ceil((drag.y - (rect.bottom - EDGE)) / 4);
    if (delta) {
      list.scrollTop += delta;
      retarget();
    }
    drag.raf = requestAnimationFrame(autoScroll);
  }

  function dropFolder(d) {
    const targetId = d.target.li.dataset.f;
    if (targetId === LOOSE) {
      AAShelf.moveFolder(d.id, null);
      return;
    }
    const others = AAShelf.getLayout().folders.filter(f => f.id !== d.id);
    const at = others.findIndex(f => f.id === targetId);
    const next = others[at + 1];
    AAShelf.moveFolder(d.id, d.target.pos === 'before' ? targetId : next ? next.id : null);
  }

  function dropSeries(d) {
    const li = d.target.li;
    if (d.target.pos === 'into') {
      AAShelf.moveSeries(d.id, li.dataset.f, null);
      AAList.openFolder(li.dataset.f);
      return;
    }
    const folderId = li.dataset.pf;
    const siblings = [...listEl().querySelectorAll(`li.ser[data-pf="${CSS.escape(folderId)}"]`)].map(x => x.dataset.s).filter(k => k !== d.id);
    const before = d.target.pos === 'before' ? li.dataset.s : siblings[siblings.indexOf(li.dataset.s) + 1];
    AAShelf.moveSeries(d.id, folderId, before || null);
  }

  function end(apply) {
    if (!drag) return;
    const d = drag;
    drag = null;
    cancelAnimationFrame(d.raf);
    clearMarks();
    d.li.classList.remove('dragging');
    if (!apply || !d.target) return;
    if (d.type === 'f') dropFolder(d);
    else dropSeries(d);
    AAList.render();
    AAList.markActive();
  }

  function onDown(e) {
    const grip = e.target.closest('.handle');
    if (!grip || !AAList.isEditing()) return;
    e.preventDefault();
    const [type, ...rest] = grip.dataset.drag.split(':');
    const li = grip.closest('li');
    drag = { type, id: rest.join(':'), li, x: e.clientX, y: e.clientY, target: null, pointerId: e.pointerId, raf: 0 };
    li.classList.add('dragging');
    grip.setPointerCapture(e.pointerId);
    drag.raf = requestAnimationFrame(autoScroll);
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    retarget();
  }

  function bind() {
    const list = listEl();
    list.addEventListener('pointerdown', onDown);
    list.addEventListener('pointermove', onMove);
    list.addEventListener('pointerup', e => {
      if (drag && e.pointerId === drag.pointerId) end(true);
    });
    list.addEventListener('pointercancel', () => end(false));
  }

  window.AADrag = { bind };
})();
