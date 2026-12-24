/* 서가 묶음(.aapack) — 글 · 폴더 배치 · 읽은 기록을 파일 하나로 묶어 다른 기기에서 연다.
 * 12-25 망령 「폰으로 키니까 넣어둔 자료들 안보이는데」: 글은 넣은 브라우저 안에만 있으므로(서버에 안 올린다) 파일로 옮긴다.
 * 모양: 「AAPACK1\n」 + [길이 4바이트][머리 JSON] + 글마다 [목록 길이 4][본문 길이 4][목록 JSON][gzip 본문].
 * 한 편씩 잘라 읽고 쓰므로 1,000편이 넘어도 폰의 메모리를 넘기지 않는다 */
(function () {
  'use strict';
  const { LS } = AAUtil;
  const { state } = AAState;

  const MAGIC = 'AAPACK1\n';
  const EXT = /\.aapack$/i;
  /* 이만큼 모일 때마다 Blob 으로 넘긴다(브라우저가 디스크에 내려놓을 수 있게) · 한 번에 저장하는 편 수 */
  const FLUSH_BYTES = 8 * 1048576;
  const BATCH = 20;
  const RECORD_KEYS = ['read', 'pos', 'repairOverride', 'joinOverride'];

  function u32(n) {
    const out = new Uint8Array(4);
    new DataView(out.buffer).setUint32(0, n, true);
    return out;
  }

  function json(value) {
    return new TextEncoder().encode(JSON.stringify(value));
  }

  async function through(bytes, stream) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  }

  function gzip(text) {
    return through(new TextEncoder().encode(text), new CompressionStream('gzip'));
  }

  async function gunzip(bytes) {
    return new TextDecoder().decode(await through(bytes, new DecompressionStream('gzip')));
  }

  function headOf(posts) {
    const head = { app: 'aa-viewer', v: 1, at: new Date().toISOString(), count: posts.length, layout: AAShelf.getLayout() };
    RECORD_KEYS.forEach(key => {
      head[key] = state[key];
    });
    return head;
  }

  /* 글들 → Blob. info 는 묶음 머리(배치 · 기록까지 담으려면 headOf). onStep(끝낸 편 수, 전체) */
  async function build(posts, info, onStep) {
    const head = json(info);
    const done = [];
    let parts = [MAGIC, u32(head.length), head];
    let size = 0;
    for (let i = 0; i < posts.length; i++) {
      const meta = json(posts[i]);
      const body = (await AAStore.readPacked(posts[i].id)) || (await gzip(await AAStore.readText(posts[i].id)));
      parts.push(u32(meta.length), u32(body.length), meta, body);
      size += meta.length + body.length;
      if (size > FLUSH_BYTES) {
        done.push(new Blob(parts));
        parts = [];
        size = 0;
      }
      if (onStep) onStep(i + 1, posts.length);
    }
    return new Blob([...done, ...parts], { type: 'application/octet-stream' });
  }

  /* 파일을 앞에서부터 잘라 읽는 도구. 모자라면(받다 만 파일) 오류를 낸다 */
  function reader(file) {
    let at = 0;
    const take = async n => {
      if (at + n > file.size) throw new Error('short');
      const bytes = new Uint8Array(await file.slice(at, at + n).arrayBuffer());
      at += n;
      return bytes;
    };
    const num = async () => new DataView((await take(4)).buffer).getUint32(0, true);
    const obj = async n => JSON.parse(new TextDecoder().decode(await take(n)));
    return { take, num, obj, skip: n => (at += n) };
  }

  /* 묶음 파일의 머리. 묶음이 아니면 null */
  async function open(file) {
    try {
      const r = reader(file);
      if (new TextDecoder().decode(await r.take(MAGIC.length)) !== MAGIC) return null;
      const head = await r.obj(await r.num());
      return head.app === 'aa-viewer' ? { head, r } : null;
    } catch (e) {
      return null;
    }
  }

  /* 글을 서가에 넣는다. 이미 있는 글은 건너뛰므로 중간에 끊겨도 다시 열면 이어진다 → {added, dup, failed} */
  async function readPosts({ head, r }, onStep) {
    const have = new Set(state.posts.map(p => p.id));
    const sum = { added: 0, dup: 0, failed: '' };
    let batch = [];
    const flush = async () => {
      if (!batch.length) return true;
      if (!(await AAStore.putPacked(batch))) return false;
      batch.forEach(p => state.posts.push(p.meta));
      sum.added += batch.length;
      batch = [];
      return true;
    };
    for (let i = 0; i < head.count; i++) {
      let post = null;
      try {
        const metaLen = await r.num();
        const bodyLen = await r.num();
        const meta = await r.obj(metaLen);
        if (have.has(meta.id)) {
          r.skip(bodyLen);
          sum.dup++;
        } else post = { meta, gz: await r.take(bodyLen) };
      } catch (e) {
        sum.failed = 'cut';
        break;
      }
      if (post) batch.push(post);
      if (batch.length >= BATCH && !(await flush())) {
        sum.failed = 'full';
        return sum;
      }
      onStep(i + 1, head.count);
    }
    if (!(await flush())) sum.failed = 'full';
    return sum;
  }

  /* 묶음 파일의 본문 모두 → [{id, gz}] */
  async function readBodies(file) {
    const pack = await open(file);
    if (!pack) throw new Error('묶음 파일이 깨져 있어요');
    const list = [];
    for (let i = 0; i < pack.head.count; i++) {
      const metaLen = await pack.r.num();
      const bodyLen = await pack.r.num();
      const meta = await pack.r.obj(metaLen);
      list.push({ id: meta.id, gz: await pack.r.take(bodyLen) });
    }
    return list;
  }

  /* 빈 서가였으면 폴더 배치까지 그대로, 글이 있던 서가면 읽은 기록만 보탠다 */
  function applyRecords(head, wasEmpty) {
    if (wasEmpty && head.layout) AAShelf.replaceLayout(head.layout);
    RECORD_KEYS.forEach(key => {
      state[key] = Object.assign({}, head[key], state[key]);
    });
    LS.set('read', state.read);
    LS.set('pos', state.pos);
    AAState.saveOverrides();
  }

  window.AAPack = { build, headOf, open, readPosts, readBodies, applyRecords, gunzip, isPack: file => EXT.test(file.name) };
})();
