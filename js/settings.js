/* 설정 창 — 보기(화면 · 종이 · 줄 간격) · 글꼴 · 폴더별 줄 정리 · 백업(서가 배치와 읽은 기록) */
(function () {
  'use strict';
  const { $, esc, LS, toast, download } = AAUtil;
  const { state } = AAState;
  const S = state.settings;

  const FIX_OPTIONS = [
    ['off', '끔'],
    ['auto', '자동'],
    ['on', '항상']
  ];
  /* 백업에 담는 저장 값(글 본문은 담지 않는다 — 폴더를 다시 불러오면 된다) */
  const BACKUP_KEYS = ['settings', 'layout', 'read', 'pos', 'repairOverride', 'widthJoin', 'foldClosed', 'serOpen'];
  let userFontName = '';

  /* 이 기기에 그 글꼴이 깔려 있는지: 기본 글꼴만 썼을 때와 폭이 달라지는지로 안다 */
  function hasFont(name) {
    const ctx = document.createElement('canvas').getContext('2d');
    const probe = 'あいうＡＢｱｲabcIl1|가나다　 ＿￣';
    return ['monospace', 'serif'].some(base => {
      ctx.font = '40px ' + base;
      const plain = ctx.measureText(probe).width;
      ctx.font = `40px "${name}", ${base}`;
      return ctx.measureText(probe).width !== plain;
    });
  }

  function options(list, selected) {
    return list.map(([value, label]) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`).join('');
  }

  function fillFontSelects() {
    const fonts = AAView.FONTS.filter(f => f.key !== 'user' || userFontName).map(f => [f.key, f.label]);
    if (S.font === 'user' && !userFontName) S.font = 'auto';
    $('#fontSel').innerHTML = options(fonts, S.font);
    $('#hangulSel').innerHTML = options(
      AAView.HANGUL.map(f => [f.key, f.label]),
      S.hangul
    );
    const local = hasFont('MS PGothic') || hasFont('ＭＳ Ｐゴシック');
    $('#fontStat').textContent = local
      ? '이 기기에는 MS PGothic 이 있어요. 「자동」 이면 그 글꼴로 보여요.'
      : '이 기기에는 MS PGothic 이 없어서 내장 글꼴로 보여요. 글자 폭이 같아서 PC 와 같은 배치예요.';
    $('#userFontName').textContent = userFontName;
  }

  /* 폴더마다 줄 정리 방식과 조각 잇기 기본값 */
  function fillFolderFix() {
    const rows = AAShelf.getLayout().folders.map(
      f =>
        `<div class="fix-row" data-f="${esc(f.id)}"><span class="nm">${esc(f.name)}</span><select data-fix aria-label="${esc(f.name)} 줄 정리">${options(FIX_OPTIONS, f.fix || 'off')}</select><label class="chk"><input type="checkbox" data-join${f.join ? ' checked' : ''}> 조각 잇기</label></div>`
    );
    $('#folderFix').innerHTML = rows.join('');
  }

  /* 고르는 단추 줄(.seg[data-setting])에 지금 값을 표시한다 */
  function fillSegments() {
    document.querySelectorAll('.seg[data-setting] button').forEach(btn => {
      const key = btn.parentElement.dataset.setting;
      btn.setAttribute('aria-pressed', String(String(S[key]) === btn.dataset.v));
    });
  }

  /* 깃허브 보관함 칸: 이었으면 상태와 받기 · 끊기, 안 이었으면 저장소와 암호 칸. 쓰기 칸은 폴더에 쓸 수 있는 브라우저(PC 크롬 · 엣지)에만 */
  function fillRemote() {
    const repo = AARemote.linked();
    $('#remoteOff').hidden = !!repo;
    $('#remoteOn').hidden = !repo;
    $('#remoteName').textContent = repo;
    $('#remoteWriteBox').hidden = !window.showDirectoryPicker;
    $('#writePass').value = AARemote.savedPass();
  }

  function onConnect(e) {
    e.preventDefault();
    const repo = $('#remoteRepo')
      .value.trim()
      .replace(/^https:\/\/github\.com\//, '')
      .replace(/(\.git)?\/?$/, '');
    const pass = $('#remotePass').value;
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !pass) {
      toast('저장소 이름(계정/저장소)과 암호를 모두 넣어 주세요.');
      return;
    }
    $('#remotePass').value = '';
    AALibrary.connectRemote(repo, pass);
  }

  function onWrite(e) {
    e.preventDefault();
    AALibrary.writeRemote($('#writePass').value);
  }

  /* 기기끼리 이어 읽기 칸: 로그인했으면 계정과 상태, 아니면 로그인 칸. 이 브라우저가 웹툴에 로그인돼 있으면 한 번에 잇는 단추 */
  function fillSync() {
    const who = AASync.who();
    const webtool = AASync.webtoolAcct();
    $('#syncOff').hidden = !!who;
    $('#syncOn').hidden = !who;
    $('#syncName').textContent = who;
    $('#syncState').textContent = AASync.status();
    $('#syncBorrow').hidden = !webtool;
    if (webtool) $('#syncBorrow').textContent = `웹툴에 로그인한 ${webtool.uid} 계정으로 잇기`;
  }

  function afterSync() {
    fillSync();
    if (AAHome.isShown()) AAHome.render();
  }

  async function onLogin(e) {
    e.preventDefault();
    const uid = $('#syncId').value.trim();
    const pw = $('#syncPw').value;
    if (!uid || !pw) {
      toast('아이디와 비밀번호를 모두 넣어 주세요.');
      return;
    }
    $('#syncGo').disabled = true;
    try {
      const ok = await AASync.login(uid, pw);
      toast(ok ? '로그인했어요. 읽은 기록이 이 계정의 다른 기기와 이어져요.' : '아이디나 비밀번호가 맞지 않아요.');
      if (ok) $('#syncPw').value = '';
    } catch (err) {
      toast('지금은 로그인하지 못했어요. 인터넷을 확인하고 다시 해 주세요.');
    }
    $('#syncGo').disabled = false;
    afterSync();
  }

  /* 12-29 망령 「디코 인증으로 바꿔서 관리하지?」: 웹툴 계정의 디스코드 로그인(웹툴 저장소의 OM_DC)이 켜져 있으면 단추를 둔다.
     읽던 화면을 두고 새 탭으로 다녀오고, 들어오면 그 계정을 빌려 잇는다. 인터넷이 없으면 OM_DC 도 없다 */
  async function addDiscord() {
    if (!window.OM_DC) return;
    const conf = await OM_DC.conf();
    if (!conf.client) return;
    let asked = false;
    const go = () => {
      asked = true;
      OM_DC.start({ tab: true });
    };
    $('#syncDc').append(OM_DC.button('디스코드로 로그인', go));
    OM_DC.onChange(a => {
      if (asked && a && !AASync.who()) AASync.borrow().then(afterSync);
      else fillSync();
    });
    if (!conf.login_pw) document.querySelectorAll('#syncOff .set, #syncGo').forEach(el => (el.hidden = true));
  }

  function bindSync() {
    AASync.watchStatus(fillSync);
    addDiscord();
    $('#syncOff').onsubmit = onLogin;
    $('#syncBorrow').onclick = () => AASync.borrow().then(afterSync);
    $('#syncNow').onclick = () => AASync.run();
    $('#syncOut').onclick = () => AASync.logout().then(afterSync);
  }

  function fill() {
    fillSync();
    fillRemote();
    fillSegments();
    fillFontSelects();
    fillFolderFix();
    $('#repairSel').value = S.repair;
    showUsage();
  }

  async function showUsage() {
    const mb = await AAStore.usageMB();
    const count = state.posts.length.toLocaleString();
    $('#storeNote').textContent = mb == null ? `글 ${count}편` : `글 ${count}편 · 이 브라우저에 저장된 양 약 ${mb.toLocaleString()}MB`;
  }

  /* 폴더(또는 「그 밖의 글」)의 줄 정리 방식을 바꾸면, 화마다 눌러 둔 것은 지워서 새 방식이 그대로 보이게 한다 */
  function clearOverrides(folder) {
    for (const id of Object.keys(state.repairOverride)) {
      const p = AAState.find(id);
      const own = p ? AAShelf.folderOf(AAShelf.seriesKey(p)) : null;
      if (!p || own === folder) delete state.repairOverride[id];
    }
    AAState.saveOverrides();
  }

  function afterFixChange(folder) {
    clearOverrides(folder);
    AAList.render();
    AAList.markActive();
    AAReader.refresh();
  }

  function onFolderFix(e) {
    const row = e.target.closest('.fix-row');
    const folder = row && AAShelf.folderById(row.dataset.f);
    if (!folder) return;
    folder.fix = row.querySelector('[data-fix]').value;
    folder.join = row.querySelector('[data-join]').checked;
    AAShelf.save();
    afterFixChange(folder);
  }

  function setView(key, value) {
    S[key] = value;
    AAState.saveSettings();
    AAView.apply();
  }

  function onSegment(e) {
    const btn = e.target.closest('.seg[data-setting] button');
    if (!btn) return;
    const seg = btn.parentElement;
    setView(seg.dataset.setting, 'number' in seg.dataset ? Number(btn.dataset.v) : btn.dataset.v);
    fillSegments();
  }

  async function useFont(rec) {
    try {
      const face = new FontFace('AAUserFont', rec.data);
      await face.load();
      document.fonts.add(face);
      userFontName = rec.label;
      return true;
    } catch (e) {
      toast('이 폰트 파일은 읽을 수 없어요. .ttf, .otf, .woff 파일인지 확인해 주세요.');
      return false;
    }
  }

  async function onUserFont(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const rec = { name: 'user', label: file.name, data: await file.arrayBuffer() };
    if (!(await useFont(rec))) return;
    await AAStore.putFont(rec);
    setView('font', 'user');
    fillFontSelects();
    toast(file.name + ' 폰트로 보여 드려요');
  }

  /* 전에 불러온 폰트 파일을 다시 싣는다(시작할 때) */
  async function restoreFont() {
    const rec = await AAStore.getFont();
    if (rec && rec.data) await useFont(rec);
  }

  function exportBackup() {
    const data = { app: 'aa-viewer', v: 1, at: new Date().toISOString() };
    BACKUP_KEYS.forEach(key => {
      data[key] = LS.get(key, null);
    });
    download(JSON.stringify(data), `AA열람기_백업_${data.at.slice(0, 10)}.json`);
    toast('백업을 내려받았어요. 다른 기기에서는 글을 먼저 불러온 뒤 「백업 불러오기」 로 넣어 주세요.');
  }

  async function importBackup(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let data = null;
    try {
      data = JSON.parse(await file.text());
    } catch (err) {
      data = null;
    }
    if (!data || data.app !== 'aa-viewer') {
      toast('AA 열람기 백업 파일이 아니에요.');
      return;
    }
    BACKUP_KEYS.filter(key => data[key] != null).forEach(key => LS.set(key, data[key]));
    LS.set('syncAll', true);
    location.reload();
  }

  function open() {
    AAMenu.closeAll();
    fill();
    AAMenu.showModal('#settings', true);
  }

  function openAt(sel) {
    open();
    $(sel).scrollIntoView();
  }

  function bind() {
    $('#settings').addEventListener('click', onSegment);
    $('#fontSel').onchange = e => setView('font', e.target.value);
    $('#hangulSel').onchange = e => setView('hangul', e.target.value);
    $('#repairSel').onchange = e => {
      S.repair = e.target.value;
      AAState.saveSettings();
      afterFixChange(null);
    };
    $('#folderFix').addEventListener('change', onFolderFix);
    $('#userFontBtn').onclick = () => $('#userFontIn').click();
    $('#userFontIn').onchange = onUserFont;
    $('#backupOut').onclick = exportBackup;
    $('#backupInBtn').onclick = () => $('#backupIn').click();
    $('#backupIn').onchange = importBackup;
    bindSync();
    $('#remoteOff').onsubmit = onConnect;
    $('#remoteCut').onclick = AALibrary.disconnectRemote;
    $('#remoteAll').onclick = AALibrary.fetchRemote;
    $('#remoteWriteBox').onsubmit = onWrite;
    $('#openSettings').onclick = open;
  }

  window.AASettings = { bind, openAt, restoreFont };
})();
