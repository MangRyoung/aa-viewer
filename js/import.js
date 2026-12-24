/* 불러오기 — 파일(TXT · 저장한 게시물 HTML)과 붙여넣은 글을 「제목 · 본문 · 출처」 로 바꾼다. 서가에 넣는 일은 app.js 가 한다 */
(function () {
  'use strict';
  const { coll } = AAUtil;

  const READABLE = /\.(html?|txt|text|aa|mlt|ast)$/i;
  /* 브라우저가 「웹페이지 저장」 때 만드는 딸린 폴더는 건너뛴다 */
  const SAVED_ASSETS = /_files(\/|$)/i;
  const FALLBACK_ENCODINGS = ['utf-8', 'euc-kr', 'shift_jis'];

  function pathOf(file) {
    return file.webkitRelativePath || file.relPath || file.name;
  }

  /* 글자 부호 알아맞히기: BOM → HTML 의 charset → UTF-8 · EUC-KR · Shift_JIS 차례로 깨지지 않는 것 */
  function decode(buf, isHtml) {
    const b = new Uint8Array(buf);
    if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder('utf-8').decode(b);
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    if (isHtml) {
      const head = new TextDecoder('windows-1252').decode(b.slice(0, 4096));
      const m = head.match(/charset\s*=\s*["']?([\w-]+)/i);
      try {
        if (m) return new TextDecoder(m[1].toLowerCase()).decode(b);
      } catch (e) {
        /* 모르는 charset 이면 아래에서 다시 맞힌다 */
      }
    }
    for (const enc of FALLBACK_ENCODINGS) {
      try {
        return new TextDecoder(enc, { fatal: true }).decode(b);
      } catch (e) {
        /* 다음 부호로 */
      }
    }
    return new TextDecoder('euc-kr').decode(b);
  }

  const BLOCK_TAG = /^(P|DIV|LI|TR|H[1-6]|BLOCKQUOTE|TABLE|SECTION|ARTICLE|UL|OL|DL|DT|DD|HR|CENTER)$/;
  const NOT_BODY =
    'script,style,noscript,iframe,button,form,select,#bo_vc,#bo_vc_w,.bo_vc,#bo_v_share,#bo_v_file,#bo_v_link,.bo_v_nb,nav,header,footer,aside';
  const KEEPS_SPACES = /white-space\s*:\s*pre/i;

  /* 게시물 본문 요소를 줄바꿈이 살아 있는 글로. <br> · <p> 가 하나도 없으면 통째로 pre 처럼 읽는다 */
  function htmlToText(el) {
    const root = el.cloneNode(true);
    root.querySelectorAll(NOT_BODY).forEach(n => n.remove());
    const structural = root.querySelectorAll('br,p').length > 0;
    let out = '';
    const breakLine = () => {
      if (out && !out.endsWith('\n')) out += '\n';
    };
    const walk = (n, pre) => {
      if (n.nodeType === 3) {
        out += pre ? n.data : n.data.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ');
        return;
      }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (tag === 'BR') {
        out += '\n';
        return;
      }
      if (tag === 'IMG') {
        const src = n.getAttribute('src');
        out += src ? `[이미지: ${src}]` : '[이미지]';
        return;
      }
      const isPre = pre || tag === 'PRE' || tag === 'TEXTAREA' || tag === 'XMP' || KEEPS_SPACES.test(n.getAttribute('style') || '');
      const block = BLOCK_TAG.test(tag);
      if (block) breakLine();
      for (const c of n.childNodes) walk(c, isPre);
      if (block) breakLine();
    };
    walk(root, !structural);
    return out;
  }

  const TITLE_SELECTORS = ['#bo_v_title .bo_v_tit', '.bo_v_tit', '#bo_v_title', '.view-title', '.board-view .title', 'article h1', 'h1'];
  const BODY_SELECTORS = [
    '#bo_v_con',
    '.bo_v_con',
    '#bo_v_atc',
    '.view-content',
    '.view_content',
    '.xe_content',
    '.document_content',
    'article .content',
    'article'
  ];

  function firstWithText(doc, selectors) {
    for (const s of selectors) {
      const e = doc.querySelector(s);
      if (e && e.textContent.trim()) return e;
    }
    return null;
  }

  /* 저장한 게시물 · 붙여넣은 HTML 에서 제목 · 본문 · 원문 주소를 꺼낸다 */
  function extractHtml(html, fallbackTitle) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const titleEl = firstWithText(doc, TITLE_SELECTORS);
    let title = titleEl ? titleEl.textContent.replace(/\s+/g, ' ').trim() : '';
    if (!title && doc.title) title = doc.title.split(/\s+[>|:<]\s+|\s+-\s+/)[0].trim();
    let body = firstWithText(doc, BODY_SELECTORS);
    if (!body) {
      const pres = [...doc.querySelectorAll('pre')].sort((a, b) => b.textContent.length - a.textContent.length);
      body = pres[0] || doc.body;
    }
    const canon = doc.querySelector('link[rel=canonical]');
    return {
      title: title || fallbackTitle,
      url: canon ? canon.getAttribute('href') : '',
      text: AAText.trimBlank(AAText.normalize(htmlToText(body || doc.body)))
    };
  }

  /* 고른 파일 가운데 읽을 수 있는 것만, 경로 차례로 */
  function readable(fileList) {
    return [...fileList].filter(f => READABLE.test(f.name) && !SAVED_ASSETS.test(pathOf(f))).sort((a, b) => coll.compare(pathOf(a), pathOf(b)));
  }

  /* 파일 하나 → 글 여럿(화 머리말이 있는 TXT 는 화별로). source 는 고른 폴더 아래의 경로 */
  async function fileToItems(file) {
    const path = pathOf(file);
    const source = path
      .split('/')
      .slice(path.includes('/') ? 1 : 0)
      .join('/');
    const isHtml = /\.html?$/i.test(file.name);
    const raw = decode(await file.arrayBuffer(), isHtml);
    const baseName = file.name.replace(/\.[^.]+$/, '');
    if (isHtml) return [Object.assign(extractHtml(raw, baseName), { source })];
    const text = AAText.normalize(raw);
    const episodes = AAText.splitEpisodes(text);
    if (episodes) return episodes.map(e => Object.assign(e, { source }));
    return [{ title: baseName, text: AAText.trimBlank(text), source }];
  }

  /* 글 → 서가에 넣을 {meta, text}. 같은 글은 같은 id 가 되어 두 번 들어가지 않는다 */
  function makePost(item, index, addedBase) {
    const text = item.text;
    const id = item.url
      ? 'u' + AAText.hash(item.url + '#' + item.title)
      : 'p' + AAText.hash(item.title + '\u0000' + text.length + '\u0000' + text.slice(0, 4000) + text.slice(-2000));
    const meta = {
      id,
      title: item.title || '제목 없음',
      source: item.source || '',
      url: item.url || '',
      order: (item.source || '') + '\u0001' + String(index).padStart(5, '0'),
      addedAt: addedBase + index,
      lines: AAText.lineCount(text),
      soft: AAText.softCount(text),
      dbl: AAText.dblRatio(text)
    };
    return { meta, text };
  }

  async function readEntry(entry, files) {
    if (entry.isFile) {
      const file = await new Promise(resolve => entry.file(resolve, () => resolve(null)));
      if (!file) return;
      file.relPath = entry.fullPath.replace(/^\//, '');
      files.push(file);
      return;
    }
    if (!entry.isDirectory || SAVED_ASSETS.test(entry.name)) return;
    const reader = entry.createReader();
    let batch;
    do {
      batch = await new Promise(resolve => reader.readEntries(resolve, () => resolve([])));
      for (const child of batch) await readEntry(child, files);
    } while (batch.length);
  }

  /* 끌어다 놓은 것에서 파일을 모은다(폴더는 안까지). */
  async function droppedFiles(dataTransfer) {
    const entries = [...(dataTransfer.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    if (!entries.some(e => e.isDirectory)) return [...dataTransfer.files];
    const files = [];
    for (const entry of entries) await readEntry(entry, files);
    return files;
  }

  /* 붙여넣기: HTML 이 있으면 줄바꿈을 살려 읽고, 없으면 글 그대로 */
  function fromClipboard(clipboard) {
    const html = clipboard.getData('text/html');
    if (html) {
      const r = extractHtml(html, '');
      if (r.text) return { text: r.text, title: r.title && r.title.length < 80 ? r.title : '' };
    }
    return { text: AAText.trimBlank(AAText.normalize(clipboard.getData('text/plain') || '')), title: '' };
  }

  window.AAImport = { readable, fileToItems, makePost, droppedFiles, fromClipboard };
})();
