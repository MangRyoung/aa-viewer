/* 깃허브 보관함 — 저장소에 서가를 잠가 두고, 다른 기기에서 목록을 받아 펼친 화만 내려받는다.
 * 12-25 망령 「이 쪽 자체에 보관시킬 순 없어?」 「깃허브에 저장시키면 되잖아」: Supabase 는 용량이 빠듯해서 쓰지 않는다.
 * 12-25 망령 「열쇠까진 좀 과하다」: 깃허브 열쇠(토큰)를 만들게 하지 않는다 → 저장소는 공개로 두되,
 * 남의 작품이라 파일을 모두 암호로 잠근다(AES-GCM). 암호를 아는 기기만 읽는다. 잠그지 않은 글은 저장소에 쓰지 않는다.
 * 저장소 모양: library.aalock(배치 · 읽은 기록 · 글 목록, 글마다 pack = 묶음 이름) + packs/0001.aapack …(열 편씩, 잠김).
 * 한 번 쓴 묶음은 고치지 않고 새 글만 새 묶음에 담는다 → Push 할 때 늘어난 것만 올라간다 */
(function () {
  'use strict';
  const { LS } = AAUtil;
  const { state } = AAState;

  const RAW = 'https://raw.githubusercontent.com/';
  const INDEX = 'library.aalock';
  const PACK_DIR = 'packs';
  const PACK_POSTS = 10;
  const MAGIC = 'AALOCK1\n';
  const SALT_BYTES = 16;
  const IV_BYTES = 12;
  const KEY_ROUNDS = 310000;
  const PASS_MIN = 8;

  /* {repo, pass} — 이 기기가 읽는 보관함. 쓰기만 하는 PC 는 pass 만 따로 기억한다(writePass) */
  let link = LS.get('remote', null);
  const loading = new Map();
  const keys = new Map();
  let trouble = '';

  const TROUBLE = {
    404: '보관함을 찾지 못했어요. 저장소 이름이 맞는지, PC 에서 Push 까지 했는지 확인해 주세요.',
    offline: '인터넷에 연결되지 않아서 이 글을 받지 못했어요.',
    pass: '암호가 맞지 않아요.',
    short: `암호는 ${PASS_MIN}자 이상으로 정해 주세요.`,
    full: '이 기기의 저장 공간이 모자라서 글을 담지 못했어요.'
  };

  function fail(code) {
    trouble = TROUBLE[code] || `깃허브가 답하지 않아요(${code}). 잠시 뒤에 다시 해 주세요.`;
    return new Error(trouble);
  }

  /* 암호 + 소금 → 열쇠. 일부러 오래 걸리게 만든 계산이라 소금마다 한 번만 한다 */
  async function keyFor(pass, salt) {
    const id = pass + '\u0000' + salt.join(',');
    if (!keys.has(id)) {
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
      const how = { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: KEY_ROUNDS };
      keys.set(id, crypto.subtle.deriveKey(how, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']));
    }
    return keys.get(id);
  }

  /* 잠근 파일 = MAGIC + 소금 + iv + 잠긴 내용 */
  async function lock(pass, salt, data) {
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(pass, salt), data);
    return new Blob([MAGIC, salt, iv, body]);
  }

  function saltOf(bytes) {
    return bytes.slice(MAGIC.length, MAGIC.length + SALT_BYTES);
  }

  async function unlock(pass, buffer) {
    const bytes = new Uint8Array(buffer);
    const from = MAGIC.length + SALT_BYTES;
    if (new TextDecoder().decode(bytes.slice(0, MAGIC.length)) !== MAGIC) throw fail(404);
    try {
      const how = { name: 'AES-GCM', iv: bytes.slice(from, from + IV_BYTES) };
      return await crypto.subtle.decrypt(how, await keyFor(pass, saltOf(bytes)), bytes.slice(from + IV_BYTES));
    } catch (e) {
      throw fail('pass');
    }
  }

  /* 보관함의 파일 하나를 받아 연다. 목록은 늘 새것인지 묻고(바뀐 게 없으면 브라우저가 받아 둔 것을 쓴다), 묶음은 받아 둔 것을 쓴다 */
  async function ask(path, from = link) {
    let res;
    try {
      res = await fetch(`${RAW}${from.repo}/HEAD/${path}`, { cache: path === INDEX ? 'no-cache' : 'default' });
    } catch (e) {
      throw fail('offline');
    }
    if (!res.ok) throw fail(res.status);
    return unlock(from.pass, await res.arrayBuffer());
  }

  async function readIndex(from) {
    return JSON.parse(new TextDecoder().decode(await ask(INDEX, from)));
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

  /* 저장소와 암호를 확인하고 잇는다. 빈 서가였으면 폴더 배치까지 그대로 가져온다 */
  async function connect(repo, pass) {
    const next = { repo, pass };
    const index = await readIndex(next);
    link = next;
    LS.set('remote', link);
    const wasEmpty = !state.posts.some(p => !p.sample);
    await AAStore.keepForGood();
    const added = await merge(index);
    AAPack.applyRecords(index, wasEmpty);
    return added;
  }

  /* 열 때마다 조용히 새 글이 있는지 본다 */
  async function sync() {
    return link ? merge(await readIndex()) : 0;
  }

  /* 아직 안 받은 글은 읽을 수 없으니 서가에서도 뺀다. 받아 둔 글은 남는다 */
  async function disconnect() {
    link = null;
    LS.set('remote', null);
    const bodies = await AAStore.bodyIds();
    const lost = state.posts.filter(p => p.pack && !bodies.has(p.id)).map(p => p.id);
    await AAStore.delPosts(lost);
    state.posts = state.posts.filter(p => !lost.includes(p.id));
  }

  /* 묶음 하나(열 편)를 받아 본문을 저장한다. 같은 묶음을 두 번 받지 않는다 */
  function fetchPack(name) {
    if (!loading.has(name)) {
      const job = ask(`${PACK_DIR}/${name}`)
        .then(buffer => AAPack.readBodies(new Blob([buffer])))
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
      fail('full');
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
      if (!(await fetchPack(names[i]))) throw fail('full');
    }
    return names.length;
  }

  async function writeFile(dir, name, data) {
    const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await out.write(data);
    await out.close();
  }

  /* 폴더에 이미 쓴 목록 → {salt, posts}. 없으면 새 소금으로 시작한다. 암호가 다르면 멈춘다(두 암호가 섞이면 못 읽는다) */
  async function indexInFolder(dir, pass) {
    let buffer;
    try {
      buffer = await (await (await dir.getFileHandle(INDEX)).getFile()).arrayBuffer();
    } catch (e) {
      if (e.name !== 'NotFoundError') throw e;
      /* 잠그기 전 판(12-25 아침)이 쓴 안 잠긴 목록이 있으면 치운다. 묶음은 같은 이름으로 덮어쓴다 */
      await dir.removeEntry('library.json').catch(() => {});
      return { salt: crypto.getRandomValues(new Uint8Array(SALT_BYTES)), posts: [] };
    }
    const index = JSON.parse(new TextDecoder().decode(await unlock(pass, buffer)));
    return { salt: saltOf(new Uint8Array(buffer)), posts: index.posts };
  }

  /* 서가를 저장소 폴더에 잠가서 쓴다. 폴더에 이미 있는 글은 그대로 두고 새 글만 새 묶음으로 → {added, total} */
  async function writeFolder(dir, pass, onStep) {
    if (pass.length < PASS_MIN) throw fail('short');
    const old = await indexInFolder(dir, pass);
    LS.set('writePass', pass);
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
      const pack = await AAPack.build(part, { app: 'aa-viewer', v: 1, count: part.length });
      await writeFile(packs, name, await lock(pass, old.salt, await pack.arrayBuffer()));
      part.forEach(p => added.push(Object.assign({}, p, { pack: name })));
    }
    const posts = [...kept, ...added];
    const index = JSON.stringify(Object.assign(AAPack.headOf(posts), { posts }));
    await writeFile(dir, INDEX, await lock(pass, old.salt, new TextEncoder().encode(index)));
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
    savedPass: () => (link ? link.pass : LS.get('writePass', '')),
    trouble: () => trouble
  };
})();
