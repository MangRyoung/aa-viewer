/* 뜨는 것들 — 단추 아래에 열리는 메뉴(폰에서는 아래에서 올라오는 시트)와 가운데 창. 한 번에 하나만 열리고, 바깥을 누르거나 Esc 로 닫힌다 */
(function () {
  'use strict';
  const { $ } = AAUtil;
  const GAP = 6;

  /* 열려 있는 메뉴: {el, anchor} */
  let openMenu = null;

  function closeMenu() {
    if (!openMenu) return;
    openMenu.el.hidden = true;
    openMenu.anchor.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('menu-open');
    openMenu = null;
  }

  /* 넓은 화면: 단추 바로 아래, 오른쪽 끝을 맞춰서. 화면 밖으로 나가면 안으로 당긴다. 폰에서는 css 가 아래 시트로 만든다 */
  function place(el, anchor) {
    if (AAState.narrow.matches) {
      el.style.left = el.style.top = '';
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.right - el.offsetWidth, window.innerWidth - el.offsetWidth - 8));
    el.style.left = left + 'px';
    el.style.top = Math.min(rect.bottom + GAP, window.innerHeight - el.offsetHeight - 8) + 'px';
  }

  function toggleMenu(el, anchor) {
    const same = openMenu && openMenu.el === el;
    closeMenu();
    if (same) return;
    el.hidden = false;
    place(el, anchor);
    anchor.setAttribute('aria-expanded', 'true');
    document.body.classList.add('menu-open');
    openMenu = { el, anchor };
  }

  function showModal(sel, show) {
    const overlay = $(sel);
    overlay.hidden = !show;
    if (show) overlay.querySelector('.modal').scrollTop = 0;
  }

  function closeAll() {
    closeMenu();
    document.querySelectorAll('.overlay').forEach(o => {
      o.hidden = true;
    });
  }

  function onDocClick(e) {
    if (openMenu && !openMenu.anchor.contains(e.target)) closeMenu();
    const overlay = e.target.closest('.overlay');
    if (overlay && (e.target === overlay || e.target.closest('[data-close]'))) overlay.hidden = true;
  }

  function bind() {
    document.addEventListener('click', onDocClick);
    window.addEventListener('resize', closeMenu);
  }

  window.AAMenu = { bind, toggleMenu, closeMenu, showModal, closeAll, isOpen: () => !!openMenu };
})();
