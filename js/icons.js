/* 아이콘 — 선으로 그린 작은 그림 한 벌. 화면의 <i data-icon="이름"> 자리에 넣고, 코드에서는 AAIcon.svg('이름') 으로 쓴다 */
(function () {
  'use strict';

  /* 24×24 칸에 그리는 선(path 의 d). 굵기 · 끝 모양은 css 의 .icon 이 정한다 */
  const PATHS = {
    menu: 'M4 6h16M4 12h16M4 18h16',
    home: 'M4 5h5v14H4zM9 5h5v14H9zM15.5 6.5l4-1 3 12.5-4 1z',
    settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
    paste: 'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 3h6v4H9z',
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.6-4.6',
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7',
    up: 'M12 19V5M6 11l6-6 6 6',
    dots: 'M5 12h.01M12 12h.01M19 12h.01',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    copy: 'M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
    link: 'M14 5h5v5M19 5l-8 8M11 7H6a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5',
    fitAll: 'M4 5v14M20 5v14M8 12h8M8 12l2.5-2.5M8 12l2.5 2.5M16 12l-2.5-2.5M16 12l-2.5 2.5',
    fitBlock: 'M4 5h16v6H4zM4 14h9v5H4z',
    fitOff: 'M5 9l2.5-2v11M11.5 10h.01M11.5 15h.01M15 9l2.5-2v11',
    lines: 'M4 6h16M4 10h10M4 14h16M4 18h7M17 16l2 2 3-4',
    join: 'M4 8h7M4 16h5M13 8h7M13 8l-3 4 3 4h7',
    edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
    close: 'M6 6l12 12M18 6L6 18',
    focus: 'M8 4H5a1 1 0 0 0-1 1v3M16 4h3a1 1 0 0 1 1 1v3M8 20H5a1 1 0 0 1-1-1v-3M16 20h3a1 1 0 0 0 1-1v-3',
    keyboard: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8',
    upload: 'M12 16V4M7 9l5-5 5 5M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2',
    devices: 'M3 5h13v9H3zM6 18h7M9.5 14v4M18 9h3v10h-5v-2',
    book: 'M4 5c3-1 5-1 8 1 3-2 5-2 8-1v13c-3-1-5-1-8 1-3-2-5-2-8-1zM12 6v13'
  };

  function svg(name, extraClass) {
    return `<svg class="icon${extraClass ? ' ' + extraClass : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name] || ''}"/></svg>`;
  }

  /* root 안의 <i data-icon> 자리를 모두 채운다(<i> 에 적어 둔 class 는 그대로 옮긴다) */
  function fill(root) {
    (root || document).querySelectorAll('i[data-icon]').forEach(el => {
      el.outerHTML = svg(el.dataset.icon, el.className);
    });
  }

  window.AAIcon = { svg, fill };
})();
