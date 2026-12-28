/* 읽기 화면 — 글 열기 · 줄 정리 · 조각 잇기 · 이전/다음 · 읽은 기록 · 본문 복사 · 삭제 */
(function () {
  'use strict';
  const { $, esc, toast } = AAUtil;
  const { state } = AAState;
  const S = state.settings;

  /* 끝에서 이만큼 안으로 들어오면 다 읽은 것으로 친다(px) */
  const READ_MARGIN = 120;
  let curText = '';
  let openSeq = 0;

  /* 줄마다 빈 줄이 끼어 저장된 화 */
  function isDoubled(p) {
    return (p.dbl || 0) >= 0.6;
  }
  /* 잘린 줄이 눈에 띄게 많은 화 */
  function isCut(p) {
    return (p.soft || 0) >= 10 && p.soft / (p.lines || 1) >= 0.005;
  }
  function fixable(p) {
    return !!p && (isDoubled(p) || (p.soft || 0) > 0);
  }

  function folderOfPost(p) {
    return p.sample ? null : AAShelf.folderOf(AAShelf.seriesKey(p));
  }

  /* 줄 정리: 화에서 직접 누른 것 → 그 폴더의 설정 → (폴더 밖이면) 「그 밖의 글」 설정. 자동은 흔적이 뚜렷한 화에서만 켠다 */
  function repairOn(p) {
    if (!fixable(p)) return false;
    if (p.id in state.repairOverride) return state.repairOverride[p.id];
    const folder = folderOfPost(p);
    const mode = folder ? folder.fix : S.repair;
    if (mode === 'on') return true;
    if (mode === 'off') return false;
    return isDoubled(p) || isCut(p);
  }

  function joinDefault(p) {
    const folder = folderOfPost(p);
    return !!(folder && folder.join);
  }
  function joinOn(p) {
    return p.id in state.joinOverride ? !!state.joinOverride[p.id] : joinDefault(p);
  }

  function fixSummary(p) {
    const what = [];
    if (isDoubled(p)) what.push('줄마다 끼어 있는 빈 줄 제거');
    if (p.soft) what.push(`끊긴 줄 ${p.soft.toLocaleString()}곳 이어 붙임`);
    return what.join(' · ');
  }

  /* 줄 정리를 하고 있거나, 하면 나아질 화라는 것을 본문 위에 알린다 */
  function showNotice(p, on) {
    const box = $('#notice');
    const suggest = !on && (isDoubled(p) || p.soft >= 10);
    box.hidden = !on && !suggest;
    if (box.hidden) return;
    const summary = esc(fixSummary(p));
    const icon = AAIcon.svg('lines');
    if (on) {
      box.className = 'notice';
      box.innerHTML = `${icon}<span><b>줄 정리해서 보여 주는 중</b> ${summary}</span><button class="btn small" id="noticeBtn">파일 그대로 보기</button>`;
    } else {
      box.className = 'notice warn';
      box.innerHTML = `${icon}<span><b>줄바꿈이 어긋난 흔적이 있어요</b> ${summary}</span><button class="btn small" id="noticeBtn">줄 정리</button>`;
    }
    $('#noticeBtn').onclick = toggleRepair;
  }

  function setChecked(sel, on) {
    $(sel).setAttribute('aria-checked', String(on));
  }

  /* 더 보기 메뉴의 켬/끔 표시를 지금 글에 맞춘다 */
  function showMenuState(p, joins) {
    const repairing = repairOn(p);
    const joining = joinOn(p);
    $('#repairBtn').disabled = !fixable(p);
    setChecked('#repairBtn', repairing);
    $('#repairNote').textContent = fixable(p) ? fixSummary(p) + ' (R)' : '이 화에는 고칠 줄바꿈이 없어요';
    setChecked('#joinBtn', joining);
    $('#joinNote').textContent = joining ? `${joins.toLocaleString()}곳을 이어 붙였어요` : '남은 짧은 조각을 윗줄에 붙여 봐요';
    setChecked('#readBtn', !!state.read[p.id]);
    $('#sourceBtn').hidden = !/^https?:/.test(p.url || '');
  }

  /* 지금 글을 설정대로 다듬어 그린다 */
  function renderBody(p) {
    const on = repairOn(p);
    let text = on ? AAText.fix(curText, { dbl: isDoubled(p), soft: p.soft }) : curText;
    let joins = 0;
    if (joinOn(p)) {
      const joined = AAText.widthJoin(text, AAView.ruler());
      text = joined.text;
      joins = joined.joins;
    }
    showMenuState(p, joins);
    showNotice(p, on);
    AAView.paint(text);
  }

  function refresh() {
    const p = AAState.find(state.current);
    if (p && curText) renderBody(p);
  }

  /* 제목 위의 자리 표시(폴더 › 시리즈)와 제목 아래의 작은 정보 */
  function showHead(p, series) {
    const at = series.eps.indexOf(p) + 1;
    const index = `${at} / ${series.eps.length}`;
    const folder = series.folder ? esc(series.folder.name) + ' › ' : '';
    $('#pSeries').innerHTML = folder + esc(AAShelf.seriesName(series.key));
    $('#pTitle').textContent = p.title;
    $('#pStats').innerHTML = `<span>${(p.lines || 0).toLocaleString()}줄</span><span id="statW"></span><span class="read-chip" id="readChip"></span>`;
    $('#pIndex').textContent = $('#mIndex').textContent = index;
    $('#crumb').textContent = AAShelf.shortTitle(p.title);
    showReadMark(p);
  }

  function showReadMark(p) {
    const read = !!state.read[p.id];
    const chip = $('#readChip');
    if (chip) chip.innerHTML = read ? AAIcon.svg('check') + '읽음' : '';
    setChecked('#readBtn', read);
  }

  /* 다른 기기에서 읽음이 바뀌었을 때 지금 글의 표시를 맞춘다 */
  function refreshRead() {
    const p = AAState.find(state.current);
    if (p) showReadMark(p);
  }

  function neighbours(id) {
    const list = AAShelf.order();
    const i = list.findIndex(x => x.id === id);
    return { prev: list[i - 1], next: list[i + 1] };
  }

  /* 화 끝의 카드: 다음 글을 크게, 이전 글을 작게. 시리즈가 바뀌면 그 이름도 적는다 */
  function endCardHtml(p, prev, next) {
    const label = other => {
      const sameSeries = AAShelf.seriesKey(other) === AAShelf.seriesKey(p);
      const seriesName = sameSeries ? '' : `<small>${esc(AAShelf.seriesName(AAShelf.seriesKey(other)))}</small>`;
      return `${seriesName}<b>${esc(AAShelf.shortTitle(other.title))}</b>`;
    };
    const prevBtn = prev
      ? `<button class="end-prev" data-step="-1">${AAIcon.svg('left')}<span><i>이전 글</i>${label(prev)}</span></button>`
      : '<span></span>';
    const nextBtn = next
      ? `<button class="end-next" data-step="1"><span><i>다음 글</i>${label(next)}</span>${AAIcon.svg('right')}</button>`
      : `<button class="end-next last" data-home="1"><span><i>마지막 글이에요</i><b>서가로 돌아가기</b></span>${AAIcon.svg('home')}</button>`;
    return prevBtn + nextBtn;
  }

  /* 이전 · 다음 단추(도구 줄 · 폰 아래 줄 · 화 끝 카드)를 지금 글에 맞춘다 */
  function showPager(p) {
    const { prev, next } = neighbours(p.id);
    $('#endCard').innerHTML = endCardHtml(p, prev, next);
    document.querySelectorAll('[data-step="-1"]').forEach(btn => {
      btn.disabled = !prev;
    });
    document.querySelectorAll('[data-step="1"]').forEach(btn => {
      btn.disabled = !next;
    });
  }

  /* 글을 연다. keepScroll 이면 전에 읽던 자리로 */
  async function open(id, keepScroll) {
    const p = AAState.find(id);
    if (!p) return;
    state.current = id;
    AAState.opened(id);
    const seq = ++openSeq;
    $('#app').dataset.view = 'read';
    $('#home').hidden = true;
    $('#reader').hidden = false;
    AAMenu.closeAll();
    showHead(p, AAShelf.seriesOf(p));
    AAView.placeholder('불러오는 중…');
    AAList.reveal(id);
    AAList.markActive();
    showPager(p);
    $('#shell').classList.remove('open');
    const text = await AAStore.getText(id);
    if (seq !== openSeq) return;
    curText = text;
    if (!text && p.pack) {
      AAView.placeholder(AARemote.trouble());
      return;
    }
    renderBody(p);
    AAView.goTo(keepScroll ? state.pos[id] : 0);
    showProgress();
    markReadIfAtEnd();
  }

  /* 읽기 화면을 닫고 서가 첫 화면으로 */
  function close() {
    state.current = null;
    curText = '';
    AAHome.show();
  }

  /* 본문 위의 얇은 막대: 이 화를 얼마나 내려 읽었는지 */
  function showProgress() {
    const main = $('#main');
    const room = main.scrollHeight - main.clientHeight;
    const done = room > 0 ? Math.min(1, main.scrollTop / room) : 1;
    $('#readbarFill').style.width = (state.current ? done * 100 : 0) + '%';
  }

  function markRead(p, on) {
    if (!AAState.setRead(p.id, on)) return;
    if (p.id === state.current) showReadMark(p);
    AAList.render();
    AAList.markActive();
  }

  /* 끝까지 내려 읽으면 읽음으로(화면보다 짧은 글은 열자마자) */
  function markReadIfAtEnd() {
    const p = AAState.find(state.current);
    const main = $('#main');
    if (!p || !curText || state.read[p.id]) return;
    if (main.scrollTop + main.clientHeight >= main.scrollHeight - READ_MARGIN) markRead(p, true);
  }

  function onScroll() {
    if (!state.current || !curText) return;
    AAState.setPos(state.current, AAView.spot());
    markReadIfAtEnd();
  }

  /* 이전(-1) · 다음(+1) 글. 다음으로 넘기면 지금 글은 읽은 것으로 친다 */
  function step(d) {
    const list = AAShelf.order();
    const i = list.findIndex(x => x.id === state.current);
    const target = list[i + d];
    if (!target) return;
    if (d > 0 && list[i]) markRead(list[i], true);
    open(target.id);
  }

  function openSource() {
    const p = AAState.find(state.current);
    if (p && /^https?:/.test(p.url || '')) window.open(p.url, '_blank', 'noopener');
  }

  function toggleRead() {
    const p = AAState.find(state.current);
    if (p) markRead(p, !state.read[p.id]);
  }

  function toggleRepair() {
    const p = AAState.find(state.current);
    if (!fixable(p)) return;
    state.repairOverride[p.id] = !repairOn(p);
    AAState.saveOverrides();
    renderBody(p);
    AAList.render();
    AAList.markActive();
  }

  function toggleJoin() {
    const p = AAState.find(state.current);
    if (!p) return;
    const on = !joinOn(p);
    if (on === joinDefault(p)) delete state.joinOverride[p.id];
    else state.joinOverride[p.id] = on;
    AAState.saveOverrides();
    renderBody(p);
    if (on) toast('남은 조각을 이어 봤어요. 더 이상해 보이면 다시 눌러 끄면 돼요.');
  }

  function selectBody() {
    const sel = window.getSelection();
    const range = document.createRange();
    sel.removeAllRanges();
    range.selectNodeContents($('#wrap'));
    sel.addRange(range);
    toast('본문 전체를 선택해 두었어요. Ctrl+C(휴대폰은 「복사」)를 눌러 주세요.');
  }

  /* 지금 보이는 본문(줄 정리 반영)을 복사한다. 복사가 막힌 곳에서는 전체를 선택해 둔다 */
  async function copy() {
    const text = AAView.paintedText();
    if (!state.current || !text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast(`본문 ${AAText.lineCount(text).toLocaleString()}줄을 복사했어요`);
    } catch (e) {
      selectBody();
    }
  }

  /* 지금 글을 지운다(되돌리기 가능). 목록에서 그다음 글을 연다 */
  async function remove() {
    const p = AAState.find(state.current);
    if (!p) return;
    const text = await AAStore.readText(p.id);
    const list = AAShelf.order();
    const i = list.findIndex(x => x.id === p.id);
    const neighbour = list[i + 1] || list[i - 1];
    state.posts = state.posts.filter(x => x.id !== p.id);
    await AAStore.delPost(p.id);
    AAState.setGone([p.id], true);
    AAList.refresh();
    if (neighbour) open(neighbour.id);
    else close();
    toast(`「${AAShelf.shortTitle(p.title)}」 삭제했어요`, '되돌리기', async () => {
      if (text) await AAStore.putBatch([{ meta: p, text }]);
      else await AAStore.putMetas([p]);
      AAState.setGone([p.id], false);
      state.posts.push(p);
      AAList.refresh();
      open(p.id);
    });
  }

  window.AAReader = {
    open,
    close,
    step,
    refresh,
    refreshRead,
    repairOn,
    toggleRead,
    toggleRepair,
    toggleJoin,
    copy,
    remove,
    openSource,
    onScroll,
    showProgress
  };
})();
