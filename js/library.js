/* 서가에 글 넣고 빼기 — 시작할 때 읽어 오기 · 파일 불러오기 · 붙여넣은 글 넣기 · 전체 비우기 */
(function () {
  'use strict';
  const { $, LS, toast, download } = AAUtil;
  const { state } = AAState;

  let busy = false;

  /* 저장된 글을 읽어 온다. 처음 연 브라우저에는 예시 글을 넣어 둔다 */
  async function load() {
    const stored = await AAStore.loadAll();
    const first = stored && !stored.length && !LS.get('seeded', false);
    if (stored && !first) {
      state.posts = stored;
      return;
    }
    await AAStore.putBatch(AASamples);
    state.posts = AASamples.map(s => s.meta);
    if (stored) LS.set('seeded', true);
  }

  /* 전에 파일 하나가 통째로 한 편이 되어 들어갔는데(제목 = 파일 이름) 이번에는 화별로 나뉘면, 옛것을 치운다 */
  async function dropWhole(items) {
    if (items.length < 2) return;
    const source = items[0].source;
    const baseName = source
      .split('/')
      .pop()
      .replace(/\.[^.]+$/, '');
    const whole = state.posts.filter(p => p.source === source && p.title === baseName).map(p => p.id);
    if (!whole.length) return;
    state.posts = state.posts.filter(p => !whole.includes(p.id));
    await AAStore.delPosts(whole);
    AAState.forget(whole);
    AAState.setGone(whole, true);
  }

  /* 글들을 서가에 넣는다. 이미 있는 글은 건너뛴다 → {added, dup, ok, first} */
  async function ingest(items, addedBase) {
    const have = new Set(state.posts.map(p => p.id));
    const fresh = [];
    let dup = 0;
    items.forEach((item, i) => {
      if (!item.text || !item.text.trim()) return;
      const post = AAImport.makePost(item, i, addedBase);
      if (have.has(post.meta.id)) {
        dup++;
        return;
      }
      have.add(post.meta.id);
      fresh.push(post);
    });
    if (!fresh.length) return { added: 0, dup, ok: true, first: null };
    if (!(await AAStore.putBatch(fresh))) return { added: 0, dup, ok: false, first: null };
    fresh.forEach(post => state.posts.push(post.meta));
    AAState.setGone(
      fresh.map(post => post.meta.id),
      false
    );
    await dropWhole(items);
    return { added: fresh.length, dup, ok: true, first: fresh[0].meta.id };
  }

  async function dropSamples() {
    const samples = state.posts.filter(p => p.sample);
    state.posts = state.posts.filter(p => !p.sample);
    for (const p of samples) await AAStore.delPost(p.id);
  }

  async function readItems(file) {
    try {
      const items = await AAImport.fileToItems(file);
      return items.some(item => item.text && item.text.trim()) ? items : null;
    } catch (e) {
      return null;
    }
  }

  function importSummary(sum) {
    let msg = `${sum.added.toLocaleString()}편 불러왔어요`;
    if (sum.dup) msg += ` · ${sum.dup.toLocaleString()}편은 이미 있어요`;
    if (sum.unread) msg += ` · 읽지 못한 파일 ${sum.unread}개`;
    return sum.failed ? `브라우저 저장 공간이 부족해서 중간에 멈췄어요. ${msg}.` : msg;
  }

  /* 불러오는 동안 화면 아래에 뜨는 진행 막대 */
  function showProgress(done, total, label) {
    $('#progress').hidden = false;
    $('#progressText').textContent = label;
    $('#progressFill').style.width = Math.round((done / total) * 100) + '%';
  }

  /* 파일을 차례로 읽어 서가에 넣는다. 파일 사이사이에 쉬어서 진행 알림이 보이게 한다 */
  async function readInto(files, sum) {
    const base = Date.now();
    for (let i = 0; i < files.length; i++) {
      showProgress(i, files.length, `불러오는 중 · 파일 ${i + 1} / ${files.length} · ${sum.added.toLocaleString()}편`);
      const items = await readItems(files[i]);
      if (!items) {
        sum.unread++;
        continue;
      }
      if (!sum.first) await dropSamples();
      const r = await ingest(items, base + i * 100000);
      if (!r.ok) {
        sum.failed = true;
        return;
      }
      sum.added += r.added;
      sum.dup += r.dup;
      sum.first = sum.first || r.first;
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }

  function isBusy() {
    if (busy) toast('아직 하던 일이 있어요. 끝나면 다시 시도해 주세요.');
    return busy;
  }

  function packStep(verb) {
    return (done, total) => showProgress(done, total, `${verb} · ${done.toLocaleString()} / ${total.toLocaleString()}편`);
  }

  /* 오래 걸리는 일 하나를 진행 막대와 함께 돌린다. 실패하면 그 까닭을 알린다 */
  async function work(job) {
    if (isBusy()) return;
    AAMenu.closeAll();
    busy = true;
    try {
      await job();
    } catch (e) {
      toast(e.message || '하다가 멈췄어요. 다시 눌러 주세요.');
    } finally {
      busy = false;
      $('#progress').hidden = true;
    }
  }

  /* 서가를 파일 하나로 묶어 내려받는다(본문이 이 기기에 있는 글만) */
  function exportPack() {
    return work(async () => {
      const bodies = await AAStore.bodyIds();
      const posts = state.posts.filter(p => !p.sample && bodies.has(p.id));
      if (!posts.length) throw new Error('묶을 글이 없어요. 먼저 글을 불러와 주세요.');
      const blob = await AAPack.build(posts, AAPack.headOf(posts), packStep('묶는 중'));
      download(blob, `aa-shelf_${new Date().toLocaleDateString('sv-SE')}.aapack`);
      const mb = Math.ceil(blob.size / 1048576).toLocaleString();
      toast(`${posts.length.toLocaleString()}편을 묶었어요(${mb}MB). 폰으로 옮겨서 「서가 묶음 열기」 로 열어 주세요.`);
    });
  }

  const PACK_TROUBLE = {
    cut: '파일이 중간에 끊겨 있어요. 파일을 다시 옮겨서 한 번 더 열면 이어져요.',
    full: '이 기기의 저장 공간이 모자라서 중간에 멈췄어요. 자리를 비우고 다시 열면 이어져요.'
  };

  /* 다른 기기에서 만든 서가 묶음을 연다 */
  function importPack(file) {
    return work(async () => {
      const pack = await AAPack.open(file);
      if (!pack) throw new Error('서가 묶음(.aapack) 파일이 아니에요.');
      const wasEmpty = !state.posts.some(p => !p.sample);
      await AAStore.keepForGood();
      await dropSamples();
      const sum = await AAPack.readPosts(pack, packStep('서가 여는 중'));
      AAPack.applyRecords(pack.head, wasEmpty);
      AAList.refresh();
      AAHome.show();
      const added = `${sum.added.toLocaleString()}편 넣었어요` + (sum.dup ? ` · ${sum.dup.toLocaleString()}편은 이미 있어요` : '');
      toast(sum.failed ? `${added}. ${PACK_TROUBLE[sum.failed]}` : added);
    });
  }

  /* 깃허브 보관함을 잇는다 */
  function connectRemote(repo, pass) {
    return work(async () => {
      showProgress(0, 1, '보관함에 연결하는 중');
      const added = await AARemote.connect(repo, pass);
      await dropSamples();
      AAList.refresh();
      AAHome.show();
      toast(`보관함을 연결했어요 · ${added.toLocaleString()}편을 서가에 꽂았어요`);
    });
  }

  function disconnectRemote() {
    return work(async () => {
      await AARemote.disconnect();
      AAList.refresh();
      AAReader.close();
      toast('보관함 연결을 끊었어요. 받아 둔 글은 남아 있어요.');
    });
  }

  function fetchRemote() {
    return work(async () => {
      const n = await AARemote.fetchAll((done, total) => showProgress(done, total, `받는 중 · 묶음 ${done + 1} / ${total}`));
      toast(n ? '모두 받아 뒀어요. 이제 인터넷 없이도 볼 수 있어요.' : '이미 모두 받아 뒀어요.');
    });
  }

  /* 서가를 PC 의 저장소 폴더에 암호로 잠가서 쓴다(크롬 · 엣지 PC 판만 된다) */
  async function writeRemote(pass) {
    let dir;
    try {
      dir = await window.showDirectoryPicker({ id: 'aa-library', mode: 'readwrite' });
    } catch (e) {
      return;
    }
    await work(async () => {
      const sum = await AARemote.writeFolder(dir, pass, packStep('보관 폴더에 쓰는 중'));
      toast(`새 글 ${sum.added.toLocaleString()}편을 썼어요(모두 ${sum.total.toLocaleString()}편). GitHub Desktop 에서 Commit 하고 Push 해 주세요.`);
    });
  }

  /* 시작한 뒤 조용히 보관함의 새 글을 꽂는다. 안 되면 가진 것만 보여 준다 */
  async function syncRemote() {
    try {
      const added = await AARemote.sync();
      if (!added) return;
      AAList.refresh();
      if (AAHome.isShown()) AAHome.show();
      toast(`보관함에서 새 글 ${added.toLocaleString()}편이 왔어요`);
    } catch (e) {
      /* 오프라인이면 다음에 열 때 다시 본다 */
    }
  }

  /* 고르거나 끌어 놓은 파일들을 불러온다 */
  async function importFiles(fileList) {
    if (isBusy()) return;
    const pack = [...fileList].find(AAPack.isPack);
    if (pack) {
      importPack(pack);
      return;
    }
    const files = AAImport.readable(fileList);
    if (!files.length) {
      toast('불러올 수 있는 .txt 또는 .html 파일이 없어요.');
      return;
    }
    const sum = { added: 0, dup: 0, unread: 0, first: null, failed: false };
    busy = true;
    try {
      await readInto(files, sum);
    } finally {
      busy = false;
      $('#progress').hidden = true;
    }
    AAList.refresh();
    /* 한 편만 넣었으면 바로 열고, 여러 편이면 서가를 보여 준다 */
    if (sum.added === 1) AAReader.open(sum.first);
    else if (sum.added) AAHome.show();
    toast(importSummary(sum));
  }

  /* 붙여넣은 글 한 편 */
  async function addPasted(title, text) {
    const r = await ingest([{ title, text, source: '붙여넣기' }], Date.now());
    AAList.refresh();
    if (r.first) AAReader.open(r.first);
    if (r.added) toast('서가에 추가했어요');
    else toast(r.ok ? '같은 글이 이미 있어요' : '브라우저 저장 공간이 부족해요');
  }

  /* 글과 화별 기록을 모두 지운다. 만든 폴더와 설정은 남는다 */
  async function clearAll() {
    const n = state.posts.length;
    state.posts = [];
    if (AARemote.linked()) await AARemote.disconnect();
    await AAStore.clearPosts();
    AAState.forget();
    AAShelf.emptyShelves();
    LS.set('seeded', true);
    AAList.refresh();
    AAReader.close();
    AAMenu.closeAll();
    toast(n.toLocaleString() + '편을 모두 지웠어요');
  }

  window.AALibrary = {
    load,
    importFiles,
    addPasted,
    clearAll,
    exportPack,
    importPack,
    connectRemote,
    disconnectRemote,
    fetchRemote,
    writeRemote,
    syncRemote
  };
})();
