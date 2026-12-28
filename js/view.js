/* 본문 그리기 — 글꼴 · 글자 크기 · 폭 맞춤. 한 줄도 꺾지 않고, 넓은 그림은 화면 폭에 맞게 줄여 보여 준다 */
(function () {
  'use strict';
  const { $ } = AAUtil;
  const { state } = AAState;
  const S = state.settings;

  /* AA 글꼴. 내장 글꼴(Saitamaar)은 MS PGothic 과 글자 폭이 같아서, 글꼴이 없는 폰에서도 PC 와 같은 배치가 된다 */
  const FONTS = [
    { key: 'auto', label: '자동 (MS PGothic, 없으면 내장 글꼴)', stack: '"MS PGothic","ＭＳ Ｐゴシック","AA Saitamaar"' },
    { key: 'saitamaar', label: '내장 글꼴 (Saitamaar)', stack: '"AA Saitamaar"' },
    { key: 'gulim', label: '굴림 (한글 AA 용)', stack: '"Gulim","굴림","AA Saitamaar"' },
    { key: 'user', label: '내가 불러온 폰트', stack: '"AAUserFont","AA Saitamaar"' }
  ];
  /* AA 글꼴에 한글이 없어서 한글은 이 글꼴로 나온다. 내장 글꼴(나눔고딕코딩)은 굴림처럼 한글 한 자가 딱 전각 한 칸이다 */
  const HANGUL = [
    { key: 'auto', label: '자동 (굴림, 없으면 내장 글꼴)', stack: '"Gulim","굴림","Nanum Gothic Coding"' },
    { key: 'nanum', label: '내장 글꼴 (나눔고딕코딩)', stack: '"Nanum Gothic Coding"' },
    { key: 'malgun', label: '맑은 고딕', stack: '"Malgun Gothic","맑은 고딕","Apple SD Gothic Neo"' },
    { key: 'batang', label: '바탕', stack: '"Batang","바탕","Nanum Gothic Coding"' },
    { key: 'system', label: '시스템 기본', stack: 'sans-serif' }
  ];
  const FIT_LABEL = { all: '전체 폭 맞춤', block: '그림별 맞춤', off: '원래 크기' };
  const FIT_NEXT = { all: 'block', block: 'off', off: 'all' };
  const PAPERS = ['white', 'cream'];
  /* 한 덩이에 그리는 줄 수. 폭은 canvas 로 재고 높이는 줄 수 × 줄 높이라서, 화면 밖 덩이는 브라우저가 건너뛴다(content-visibility).
   * 16,000줄짜리 화도 멈추지 않고 열린다 */
  const CHUNK = 120;
  const IMAGE_MARK = /\[이미지:\s*(https?:\/\/[^\]\s]+)\s*\]/g;

  let segs = [];
  let fontCSS = '';
  let measureCtx = null;
  let lastAvail = -1;
  /* 두 손가락으로 벌린 배율(1 = 폭에 딱 맞음). 새로 그리거나 맞춤을 바꾸면 1 로 돌아온다 */
  const ZOOM_MAX = 5;
  let zoom = 1;
  let painted = { text: '', mode: '' };

  function byKey(list, key) {
    return list.find(x => x.key === key) || list[0];
  }

  function lineHeight() {
    return S.size + Number(S.lh);
  }

  function context() {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = `${S.size}px ${fontCSS}`;
    measureCtx.fontKerning = 'none';
    return measureCtx;
  }

  /* 글자 수로 어림한 폭(16px 기준). 가장 넓은 줄 후보를 고르는 데만 쓴다 */
  function roughWidth(s) {
    let w = 0;
    for (let i = 0; i < s.length; i++) {
      const k = s.charCodeAt(i);
      if (k === 32) w += 5;
      else if (k < 0x2e80) w += k >= 0x1100 && k <= 0x115f ? 16 : 8;
      else w += k >= 0xff61 && k <= 0xff9f ? 8 : 16;
    }
    return w;
  }

  /* 줄들 가운데 가장 넓은 폭(px). 어림으로 넓은 줄 다섯만 골라 정확히 잰다 */
  function widest(lines) {
    const top = [];
    for (const line of lines) {
      if (!line) continue;
      top.push([roughWidth(line), line]);
      top.sort((a, b) => b[0] - a[0]);
      if (top.length > 5) top.pop();
    }
    const ctx = context();
    let w = 0;
    for (const [, line] of top) w = Math.max(w, ctx.measureText(line).width);
    return Math.ceil(w * 1.01) + 2;
  }

  function remeasure() {
    for (const seg of segs) seg.w = widest(seg.lines);
  }

  /* 조각 잇기가 쓰는 자: 지금 글꼴로 잰 폭을 16px 기준으로. 같은 줄은 한 번만 잰다 */
  function ruler() {
    const ctx = context();
    const cache = new Map();
    return s => {
      let w = cache.get(s);
      if (w === undefined) {
        w = (ctx.measureText(s).width * 16) / S.size;
        cache.set(s, w);
      }
      return w;
    };
  }

  /* [이미지: 주소] 는 누를 수 있는 링크로, 나머지는 글 그대로 */
  function preOf(text) {
    const pre = document.createElement('pre');
    pre.className = 'aa';
    let last = 0;
    for (const m of text.matchAll(IMAGE_MARK)) {
      if (m.index > last) pre.appendChild(document.createTextNode(text.slice(last, m.index)));
      const a = document.createElement('a');
      a.href = m[1];
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = m[0];
      pre.appendChild(a);
      last = m.index + m[0].length;
    }
    pre.appendChild(document.createTextNode(text.slice(last) || (last ? '' : ' ')));
    return pre;
  }

  /* 본문을 덩이로 나눠 그린다. 블록별 맞춤일 때는 빈 줄로 갈린 그림마다 따로 줄인다(grp = 원래 블록) */
  function paint(text) {
    const parts = S.fitMode === 'block' ? AAText.blocks(text) : [{ text, gap: 0 }];
    const frag = document.createDocumentFragment();
    segs = [];
    parts.forEach((part, grp) => {
      const lines = part.text.split('\n');
      for (let i = 0; i < lines.length; i += CHUNK) {
        const chunk = lines.slice(i, i + CHUNK);
        const el = document.createElement('div');
        el.className = 'blk';
        el.appendChild(preOf(chunk.join('\n')));
        frag.appendChild(el);
        segs.push({ el, lines: chunk, n: chunk.length, grp, w: 0, gap: i === 0 ? part.gap : 0 });
      }
    });
    remeasure();
    zoom = 1;
    $('#wrap').replaceChildren(frag);
    painted = { text, mode: S.fitMode };
    fit();
  }

  /* 덩이마다 그 앞까지의 줄 수(블록 사이의 빈 줄도 센다)와 전체 줄 수. 맞춤 방식이 달라도 같은 줄은 같은 수가 된다 */
  function lineStarts() {
    let at = 0;
    const starts = segs.map(seg => {
      const from = at + seg.gap;
      at = from + seg.n;
      return from;
    });
    return { starts, total: Math.max(1, at) };
  }

  /* 지금 화면 맨 위에 걸린 줄이 본문의 어디쯤인지(0 = 처음, 1 = 끝) */
  function spot() {
    const top = $('#main').getBoundingClientRect().top;
    const at = segs.findIndex(seg => seg.el.getBoundingClientRect().bottom > top);
    if (at < 0) return segs.length ? 1 : 0;
    const box = segs[at].el.getBoundingClientRect();
    if (at === 0 && box.top >= top) return 0;
    const { starts, total } = lineStarts();
    const inside = Math.max(0, (top - box.top) / box.height);
    return (starts[at] + inside * segs[at].n) / total;
  }

  /* 적어 둔 자리로. 숫자는 12-28 전에 px 로 적은 것 */
  function goTo(place) {
    const main = $('#main');
    if (!place || !place.s || !segs.length) {
      main.scrollTop = typeof place === 'number' ? place : 0;
      return;
    }
    const { starts, total } = lineStarts();
    const line = place.s * total;
    const at = Math.max(
      0,
      starts.findLastIndex(from => from <= line)
    );
    main.scrollTop = 0;
    const box = segs[at].el.getBoundingClientRect();
    const inside = Math.min(1, (line - starts[at]) / segs[at].n);
    main.scrollTop = box.top + inside * box.height - main.getBoundingClientRect().top;
  }

  function placeholder(msg) {
    segs = [];
    const el = document.createElement('div');
    el.className = 'loading';
    el.textContent = msg;
    $('#wrap').replaceChildren(el);
  }

  /* 덩이 하나의 배율: 전체 폭 맞춤은 화 전체에서 가장 넓은 폭, 블록별은 그 그림의 폭이 기준 */
  function scaleOf(seg, mode, avail, natural, groupW) {
    if (mode === 'off' || avail <= 0 || seg.el.classList.contains('zoomed')) return 1;
    const base = mode === 'all' ? natural : groupW.get(seg.grp);
    return base > avail ? avail / base : 1;
  }

  function fit() {
    const wrap = $('#wrap');
    const mode = S.fitMode;
    wrap.className = 'mode-' + mode + (zoom > 1 ? ' wide' : '');
    if (!segs.length) {
      $('#scaleVal').hidden = true;
      return;
    }
    const avail = wrap.clientWidth;
    lastAvail = avail;
    const lh = lineHeight();
    const groupW = new Map();
    let natural = 0;
    for (const seg of segs) {
      groupW.set(seg.grp, Math.max(groupW.get(seg.grp) || 0, seg.w));
      natural = Math.max(natural, seg.w);
    }
    let minScale = 1;
    let prevScale = 1;
    for (const seg of segs) {
      const s = scaleOf(seg, mode, avail, natural, groupW) * zoom;
      const zoomed = seg.el.classList.contains('zoomed');
      const h = Math.ceil(seg.n * lh * s) + (zoomed ? 18 : 0);
      seg.el.firstChild.style.transform = s === 1 ? '' : `scale(${s})`;
      seg.el.style.height = h + 'px';
      seg.el.style.containIntrinsicSize = `auto ${h}px`;
      seg.el.style.width = mode === 'off' || zoom > 1 ? Math.max(Math.ceil(seg.w * s), avail) + 'px' : '';
      /* 블록 사이의 빈 줄도 둘레 그림만큼 줄인다 */
      seg.el.style.marginTop = seg.gap ? Math.round(seg.gap * lh * Math.max(s, prevScale)) + 'px' : '';
      seg.el.classList.toggle('scaled', s < zoom);
      minScale = Math.min(minScale, s);
      prevScale = s;
    }
    showScale(mode, minScale, natural);
  }

  function showScale(mode, minScale, natural) {
    const shrunk = minScale < zoom;
    const chip = $('#scaleVal');
    if (zoom > 1) chip.textContent = `확대 ${zoom.toFixed(1)}배`;
    else chip.textContent = shrunk ? (mode === 'block' ? '최소 ' : '') + Math.round(minScale * 100) + '%' : '';
    chip.hidden = !chip.textContent;
    chip.disabled = zoom === 1;
    $('#hint').hidden = !(mode === 'block' && shrunk);
    const widthEl = $('#statW');
    if (widthEl) widthEl.textContent = '최대 폭 약 ' + natural.toLocaleString() + 'px';
  }

  /* 본문만 키우고 줄인다. (x, y) 화면 자리에 있던 그림이 그 자리에 그대로 있게 밀어 준다 */
  function setZoom(next, x, y) {
    const main = $('#main');
    const wrap = $('#wrap');
    const seg = segs.find(one => one.el.getBoundingClientRect().bottom > y) || segs.at(-1);
    if (!seg) return;
    const before = seg.el.getBoundingClientRect();
    const inside = (y - before.top) / before.height;
    const left = wrap.getBoundingClientRect().left;
    const across = (wrap.scrollLeft + x - left) / zoom;
    zoom = Math.min(ZOOM_MAX, Math.max(1, next));
    fit();
    const after = seg.el.getBoundingClientRect();
    main.scrollTop += after.top + inside * after.height - y;
    wrap.scrollLeft = across * zoom - (x - left);
  }

  /* 화면 폭이 정말 바뀌었을 때만 다시 맞춘다(우리가 준 높이 때문에 다시 불리지 않게) */
  function refitIfResized() {
    if ($('#wrap').clientWidth !== lastAvail) fit();
  }

  /* 블록별 맞춤에서 줄어든 그림을 누르면 원래 크기로(옆으로 밀어 봄), 다시 누르면 돌아온다 */
  function toggleZoom(blockEl) {
    if (S.fitMode !== 'block') return;
    if (!blockEl.classList.contains('zoomed') && !blockEl.classList.contains('scaled')) return;
    blockEl.classList.toggle('zoomed');
    fit();
  }

  /* 설정을 화면에 입힌다: 글꼴 · 크기 · 줄 간격 · 종이 · 테마 */
  function apply() {
    const root = document.documentElement;
    fontCSS = `${byKey(FONTS, S.font).stack}, ${byKey(HANGUL, S.hangul).stack}, sans-serif`;
    root.style.setProperty('--aa-font', fontCSS);
    root.style.setProperty('--aa-size', S.size + 'px');
    root.style.setProperty('--aa-lh', lineHeight() + 'px');
    if (S.theme === 'auto') delete root.dataset.theme;
    else root.dataset.theme = S.theme;
    PAPERS.forEach(paper => $('#sheet').classList.toggle(paper, S.paper === paper));
    $('#sizeVal').textContent = S.size;
    document.querySelectorAll('#fitSeg button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.fit === S.fitMode)));
    requestAnimationFrame(() => {
      remeasure();
      fit();
    });
  }

  /* 맞춤 방식을 바꾼다(mode 를 안 주면 다음 것으로). 그림별 ↔ 다른 방식은 덩이 나누기가 달라서 다시 그린다 */
  function setFitMode(mode) {
    S.fitMode = mode || FIT_NEXT[S.fitMode];
    zoom = 1;
    AAState.saveSettings();
    apply();
    if (painted.mode !== S.fitMode && (painted.mode === 'block' || S.fitMode === 'block')) paint(painted.text);
    return FIT_LABEL[S.fitMode];
  }

  /* 글꼴이 늦게 실리면 폭이 달라지므로 다시 잰다 */
  function watchFonts() {
    const again = () => {
      remeasure();
      fit();
    };
    document.fonts.ready.then(again);
    document.fonts.addEventListener('loadingdone', again);
  }

  window.AAView = {
    FONTS,
    HANGUL,
    apply,
    paint,
    spot,
    goTo,
    placeholder,
    fit,
    refitIfResized,
    toggleZoom,
    setZoom,
    zoom: () => zoom,
    setFitMode,
    ruler,
    watchFonts,
    paintedText: () => painted.text
  };
})();
