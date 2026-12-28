/* 폰에서 두 손가락으로 벌리면 본문만 커진다.
 * 12-29 망령 「폰일 때 너비 좀 잘 맞춰줘」: 브라우저의 확대는 머리줄 · 도구 줄까지 통째로 키워 오른쪽이 잘리고, 그 상태로 남는다.
 * 그래서 브라우저의 확대는 끄고(index.html 의 viewport · css 의 touch-action) 여기서 본문만 키운다 */
(function () {
  'use strict';
  const { $ } = AAUtil;
  /* 이만큼도 안 벌어졌으면 폭에 딱 맞게 되돌린다 */
  const SNAP = 1.05;

  let from = null;

  function spread(touches) {
    const [a, b] = touches;
    return {
      gap: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2
    };
  }

  function onMove(e) {
    if (!from || e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    const now = spread(e.touches);
    AAView.setZoom((from.zoom * now.gap) / from.gap, now.x, now.y);
  }

  function onEnd(e) {
    if (!from || e.touches.length > 1) return;
    $('#reader').removeEventListener('touchmove', onMove);
    if (AAView.zoom() < SNAP) AAView.setZoom(1, from.x, from.y);
    from = null;
  }

  function onStart(e) {
    if (e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    from = Object.assign(spread(e.touches), { zoom: AAView.zoom() });
    $('#reader').addEventListener('touchmove', onMove, { passive: false });
  }

  function reset() {
    const box = $('#main').getBoundingClientRect();
    AAView.setZoom(1, box.left, box.top);
  }

  function bind() {
    const reader = $('#reader');
    reader.addEventListener('touchstart', onStart, { passive: false });
    reader.addEventListener('touchend', onEnd);
    reader.addEventListener('touchcancel', onEnd);
    $('#scaleVal').onclick = reset;
  }

  window.AAPinch = { bind };
})();
