/* 깃허브 보관함 — 비공개 저장소에 서가를 두고, 다른 기기에서 목록을 받아 펼친 화만 내려받는다.
 * 12-25 망령 「이 쪽 자체에 보관시킬 순 없어?」 「깃허브에 저장시키면 되잖아」: Supabase 는 용량이 빠듯해서 쓰지 않는다.
 * 남의 작품이라 공개 저장소에는 연결하지 않는다(connect 가 확인한다).
 * 저장소 모양: library.json(배치 · 읽은 기록 · 글 목록, 글마다 pack = 묶음 이름) + packs/0001.aapack …(열 편씩).
 * 한 번 쓴 묶음은 고치지 않고 새 글만 새 묶음에 담는다 → Push 할 때 늘어난 것만 올라간다 */
(function () {
  'use strict';
  const { LS } = AAUtil;
  const { state } = AAState;

  const API = 'https://api.github.com/repos/';
  const INDEX = 'library.json';
  const PACK_DIR = 'packs';
  const PACK_POSTS = 10;

  let link = LS.get('remote', null);
  const loading = new Map();
  let trouble = '';

  const TROUBLE = {
    401: '깃허브 열쇠가 틀렸거나 기한이 지났어요. 설정에서 새 열쇠를 넣어 주세요.',
    403: '이 열쇠로는 그 저장소를 읽을 수 없어요. 열쇠의 Contents 권한을 확인해 주세요.',
    404: '저장소를 찾지 못했어요. 이름과, 열쇠에 그 저장소가 들어 있는지 확인해 주세요.',
    empty: '저장소에 아직 서가가 없어요. PC 에서 「보관 폴더에 쓰기」 를 한 뒤 Push 해 주세요.',
    offline: '인터넷에 연결되지 않아서 이 글을 받지 못했어요.',
    public: '공개 저장소라서 연결하지 않았어요. 깃허브에서 비공개(Private)로 바꾼 뒤 다시 눌러 주세요.'
  };

  function fail(code) {
    trouble = TROUBLE[code] || `깃허브가 답하지 않아요(${code}). 잠시 뒤에 다시 해 주세요.`;
    return new Error(trouble);
  }

  /* tag 를 주면 「그때와 같으면 보내지 마」 로 묻는다(304 = 바뀐 것 없음, 깃허브 사용 한도에도 안 잡힌다) */
  async function ask(path, accept, from = link, tag = '') {
    const headers = { Accept: accept, Authorization: 'Bearer ' + from.token };
    if (tag) headers['If-None-Match'] = tag;
    let res;
    try {
      res = await fetch(API + from.repo + path, { cache: 'no-store', headers });
    } catch (e) {
      throw fail('offline');
    }
    if (res.status === 304) return res;
    if (!res.ok) throw fail(res.status === 404 && path.endsWith(INDEX) ? 'empty' : res.status);
    return res;
  }

  function askFile(path, from, tag) {
    return ask('/contents/' + path, 'application/vnd.github.raw+json', from, tag);
  }

  /* 서가 목록. tag 와 같으면 null. 받은 목록의 표(tag)는 index.tag 에 */
  async function readIndex(from, tag) {
    const res = await askFile(INDEX, from, tag);
    if (res.status === 304) return null;
    const index = await res.json();
    if (index.app !== 'aa-viewer') throw fail('empty');
    index.tag = res.headers.get('ETag') || '';
    return index;
  }

  /* 목록에서 새 글을 서가에 꽂고, 보관함에서 사라진 글은 뺀다 → 새로 꽂은 편 수 */
  async function merge(index) {
    const have = new Set(state.posts.map(p => p.id));
    const listed = new Set(index.posts.map(p => p.id));
    const fresh = index.posts.filter(p => !have.has(p.id) && !AAState.isGone(p.id));
    const lost = state.posts.filter(p => p.pack && !listed.has(p.id)).map(p => p.id);
    if (lost.length) {
      await AAStore.delPosts(lost);
      state.posts = state.posts.filter(p => !lost.includes(p.id));
    }
    await AAStore.putMetas(fresh);
    fresh.forEach(p => state.posts.push(p));
    return fresh.length;
  }

  /* 저장소와 열쇠를 확인하고 잇는다. 빈 서가였으면 폴더 배치까지 그대로 가져온다 */
  async function connect(repo, token) {
    const next = { repo, token };
    const info = await (await ask('', 'application/vnd.github+json', next)).json();
    if (!info.private) throw fail('public');
    const index = await readIndex(next);
    link = next;
    LS.set('remote', link);
    const wasEmpty = !state.posts.some(p => !p.sample);
    await AAStore.keepForGood();
    const added = await merge(index);
    AAPack.applyRecords(index, wasEmpty);
    LS.set('remoteTag', index.tag);
    return added;
  }

  /* 열 때마다 조용히 새 글이 있는지 본다. 목록이 지난번과 같으면 내려받지 않는다 */
  async function sync() {
    if (!link) return 0;
    const index = await readIndex(link, LS.get('remoteTag', ''));
    if (!index) return 0;
    const added = await merge(index);
    LS.set('remoteTag', index.tag);
    return added;
  }

  /* 아직 안 받은 글은 읽을 수 없으니 서가에서도 뺀다. 받아 둔 글은 남는다 */
  async function disconnect() {
    link = null;
    LS.set('remote', null);
    LS.set('remoteTag', '');
    const bodies = await AAStore.bodyIds();
    const lost = state.posts.filter(p => p.pack && !bodies.has(p.id)).map(p => p.id);
    await AAStore.delPosts(lost);
    state.posts = state.posts.filter(p => !lost.includes(p.id));
  }

  /* 묶음 하나(열 편)를 받아 본문을 저장한다. 같은 묶음을 두 번 받지 않는다 */
  function fetchPack(name) {
    if (!loading.has(name)) {
      const job = askFile(`${PACK_DIR}/${name}`)
        .then(res => res.blob())
        .then(AAPack.readBodies)
        .then(AAStore.putBodies)
        .finally(() => loading.delete(name));
      loading.set(name, job);
    }
    return loading.get(name);
  }

  /* 본문이 없는 글이면 받아 온다. 받았으면 true */
  async function fetchFor(id) {
    const p = AAState.find(id);
    if (!link || !p || !p.pack) return false;
    try {
      if (await fetchPack(p.pack)) return true;
      trouble = '이 기기의 저장 공간이 모자라서 글을 담지 못했어요.';
      return false;
    } catch (e) {
      return false;
    }
  }

  /* 아직 안 받은 묶음을 모두 받는다 */
  async function fetchAll(onStep) {
    const bodies = await AAStore.bodyIds();
    const names = [...new Set(state.posts.filter(p => p.pack && !bodies.has(p.id)).map(p => p.pack))];
    for (let i = 0; i < names.length; i++) {
      onStep(i, names.length);
      if (!(await fetchPack(names[i]))) throw new Error('이 기기의 저장 공간이 모자라서 중간에 멈췄어요.');
    }
    return names.length;
  }

  async function writeFile(dir, name, data) {
    const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await out.write(data);
    await out.close();
  }

  async function indexInFolder(dir) {
    try {
      return JSON.parse(await (await (await dir.getFileHandle(INDEX)).getFile()).text());
    } catch (e) {
      if (e.name === 'NotFoundError') return { posts: [] };
      throw e;
    }
  }

  /* 서가를 저장소 폴더에 쓴다. 폴더에 이미 있는 글은 그대로 두고 새 글만 새 묶음으로 → {added, total} */
  async function writeFolder(dir, onStep) {
    const old = await indexInFolder(dir);
    const kept = old.posts.filter(p => !AAState.isGone(p.id));
    const have = new Set(kept.map(p => p.id));
    const bodies = await AAStore.bodyIds();
    const fresh = state.posts.filter(p => !p.sample && !have.has(p.id) && bodies.has(p.id));
    fresh.sort((a, b) => AAUtil.coll.compare(a.order || '', b.order || ''));
    const packs = await dir.getDirectoryHandle(PACK_DIR, { create: true });
    let no = Math.max(0, ...old.posts.map(p => parseInt(p.pack, 10)));
    const added = [];
    for (let i = 0; i < fresh.length; i += PACK_POSTS) {
      onStep(i, fresh.length);
      const name = String(++no).padStart(4, '0') + '.aapack';
      const part = fresh.slice(i, i + PACK_POSTS);
      await writeFile(packs, name, await AAPack.build(part, { app: 'aa-viewer', v: 1, count: part.length }));
      part.forEach(p => added.push(Object.assign({}, p, { pack: name })));
    }
    const posts = [...kept, ...added];
    await writeFile(dir, INDEX, JSON.stringify(Object.assign(AAPack.headOf(posts), { posts })));
    return { added: added.length, total: posts.length };
  }

  window.AARemote = {
    connect,
    disconnect,
    sync,
    fetchFor,
    fetchAll,
    writeFolder,
    linked: () => (link ? link.repo : ''),
    trouble: () => trouble
  };
})();
