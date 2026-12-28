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
  /* 12-29 망령 「딱 이정도 사이즈가 좋아」: 보내 준 화면에서 잰 배율. 폰의 그림별 맞춤은 그림도 글도 이 크기로 두고, 넘치는 그림만 더 줄인다 */
  const PHONE_SCALE = 0.555;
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

  /* 줄 앞의 빈칸. 앞에 점 하나만 찍어 둔 줄(빈칸이 지워지지 않게 하는 버릇)은 점까지 빈칸으로 본다 */
  const LEAD = /^(?:[.．](?=[ \u3000]{2}))?[ \u3000\u00a0]*/;
  function leadOf(line) {
    return context().measureText(line.match(LEAD)[0]).width;
  }

  /* 조각의 폭과, 그림이 통째로 들여 쓰인 만큼(lead). 글은 줄마다 제 폭을 적어 둔다 */
  function remeasure() {
    for (const seg of segs) {
      seg.w = widest(seg.lines);
      if (seg.kind === 'talk') markIndent(seg);
      else seg.lead = Math.floor(seg.lines.reduce((least, line) => (line.trim() ? Math.min(least, leadOf(line)) : least), seg.w));
    }
  }

  function markIndent(seg) {
    const rows = seg.el.firstChild.children;
    seg.lines.forEach((line, i) => {
      rows[i].style.setProperty('--lead', leadOf(line) + 'px');
      rows[i].style.setProperty('--text', Math.ceil(context().measureText(line.trim()).width) + 1 + 'px');
    });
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

  /* 글 조각은 줄마다 따로 담아, 넘치는 줄만 꺾는다. 앞의 빈칸은 자리가 모자라면 줄어든다(css 의 .talk p) */
  function talkOf(lines) {
    const box = document.createElement('div');
    box.className = 'aa talk';
    for (const line of lines) {
      const p = document.createElement('p');
      p.appendChild(preOf(line.trim()));
      box.appendChild(p);
    }
    return box;
  }

  /* 본문을 덩이로 나눠 그린다. 그림별 맞춤일 때는 그림마다 따로 줄이고 글은 꺾는다(AAText.segments) */
  function paint(text) {
    const mode = AAState.fit();
    const parts = mode === 'block' ? AAText.segments(text) : [{ kind: 'art', lines: text.split('\n'), gap: 0, grp: 0 }];
    const frag = document.createDocumentFragment();
    segs = [];
    for (const { kind, lines, gap, grp } of parts) {
      for (let i = 0; i < lines.length; i += CHUNK) {
        const chunk = lines.slice(i, i + CHUNK);
        const el = document.createElement('div');
        el.className = 'blk ' + kind;
        el.appendChild(kind === 'talk' ? talkOf(chunk) : preOf(chunk.join('\n')));
        frag.appendChild(el);
        segs.push({ el, kind, lines: chunk, n: chunk.length, grp, w: 0, lead: 0, gap: i === 0 ? gap : 0 });
      }
    }
    remeasure();
    zoom = 1;
    $('#wrap').replaceChildren(frag);
    painted = { text, mode };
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

  /* 묶음(grp)마다 가장 넓은 폭과 가장 작은 들여쓰기. 전체 폭 맞춤은 화 전체가 한 묶음이다 */
  function groupBoxes() {
    const boxes = new Map();
    for (const { grp, w, lead } of segs) {
      const box = boxes.get(grp) || { w: 0, lead: Infinity };
      boxes.set(grp, { w: Math.max(box.w, w), lead: Math.min(box.lead, lead) });
    }
    return boxes;
  }

  /* 덩이 하나의 배율과 왼쪽에서 걷어 낼 폭. 기준 배율(base)로도 화면보다 넓은 그림은 왼쪽의 빈칸부터 걷고, 그래도 넓으면 줄인다 */
  function placeOf(seg, mode, avail, box, base) {
    if (mode === 'off' || avail <= 0 || seg.el.classList.contains('zoomed')) return { s: 1, cut: 0 };
    const room = avail / base;
    if (seg.kind === 'talk' || box.w <= room) return { s: base, cut: 0 };
    const cut = mode === 'block' ? Math.min(box.lead, box.w - room) : 0;
    return { s: Math.min(base, avail / (box.w - cut)), cut };
  }

  /* 글 앞의 빈칸을 줄이는 비율: 이 화의 그림들이 보통 쓰는 폭(넓은 쪽에서 10% 자리)이 화면에 맞게 줄어드는 만큼 */
  function indentScale(boxes, avail) {
    const widths = [...boxes.values()].map(box => box.w).sort((a, b) => a - b);
    return Math.min(1, avail / widths[Math.floor(widths.length * 0.9)]);
  }

  /* 글 조각은 화면 폭에서 꺾이므로 높이를 그려 보고 잰다. 폭을 모두 정한 뒤 한꺼번에 재야 느려지지 않는다 */
  function measureTalk(room) {
    const talks = segs.filter(seg => seg.kind === 'talk');
    for (const seg of talks) seg.el.firstChild.style.width = room + 'px';
    for (const seg of talks) seg.h = seg.el.firstChild.offsetHeight;
  }

  function placeTalk(seg, avail, s) {
    seg.el.firstChild.style.transform = s === 1 ? '' : `scale(${s})`;
    seg.el.style.height = Math.ceil(seg.h * s) + 'px';
    seg.el.style.width = zoom > 1 ? Math.ceil(avail * zoom) + 'px' : '';
  }

  function placeArt(seg, mode, avail, s, cut) {
    const lh = lineHeight();
    const zoomed = seg.el.classList.contains('zoomed');
    const h = Math.ceil(seg.n * lh * s) + (zoomed ? 18 : 0);
    seg.el.firstChild.style.transform = s === 1 && !cut ? '' : `scale(${s}) translateX(${-cut}px)`;
    seg.el.style.height = h + 'px';
    seg.el.style.containIntrinsicSize = `auto ${h}px`;
    seg.el.style.width = mode === 'off' || zoom > 1 ? Math.max(Math.ceil((seg.w - cut) * s), avail) + 'px' : '';
    seg.el.classList.toggle('scaled', s < zoom);
  }

  function fit() {
    const wrap = $('#wrap');
    const mode = painted.mode;
    wrap.className = 'mode-' + mode + (zoom > 1 ? ' wide' : '');
    if (!segs.length) {
      $('#scaleVal').hidden = true;
      return;
    }
    const avail = wrap.clientWidth;
    lastAvail = avail;
    const lh = lineHeight();
    const boxes = groupBoxes();
    const natural = Math.max(...[...boxes.values()].map(box => box.w));
    const base = mode === 'block' && AAState.narrow.matches ? PHONE_SCALE : 1;
    /* 두 손가락으로 벌리는 동안에는 꺾인 자리가 그대로라 다시 재지 않는다 */
    if (zoom === 1) {
      wrap.style.setProperty('--indent', indentScale(boxes, avail / base));
      measureTalk(avail / base);
    }
    let minScale = 1;
    let prevScale = 1;
    for (const seg of segs) {
      const place = placeOf(seg, mode, avail, boxes.get(seg.grp), base);
      const s = place.s * zoom;
      if (seg.kind === 'talk') placeTalk(seg, avail, s);
      else placeArt(seg, mode, avail, s, place.cut);
      /* 블록 사이의 빈 줄도 둘레 그림만큼 줄인다 */
      seg.el.style.marginTop = seg.gap ? Math.round(seg.gap * lh * Math.max(s, prevScale)) + 'px' : '';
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
    if (painted.mode && painted.mode !== AAState.fit()) apply();
    else if ($('#wrap').clientWidth !== lastAvail) fit();
  }

  /* 블록별 맞춤에서 줄어든 그림을 누르면 원래 크기로(옆으로 밀어 봄), 다시 누르면 돌아온다 */
  function toggleZoom(blockEl) {
    if (painted.mode !== 'block') return;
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
    document.querySelectorAll('#fitSeg button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.fit === AAState.fit())));
    requestAnimationFrame(() => {
      if (segs.length && painted.mode !== AAState.fit()) {
        paint(painted.text);
        return;
      }
      remeasure();
      fit();
    });
  }

  /* 맞춤 방식을 바꾼다(mode 를 안 주면 다음 것으로). 그림별은 덩이 나누기가 달라서 다시 그린다. 보던 자리는 그대로 둔다 */
  function setFitMode(mode) {
    const next = mode || FIT_NEXT[AAState.fit()];
    const place = { s: spot() };
    AAState.setFit(next);
    apply();
    if (segs.length) {
      paint(painted.text);
      goTo(place);
    }
    return FIT_LABEL[next];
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
