-- AA 열람기의 읽은 기록 맞추기 (js/sync.js 의 짝). 웹툴 저장소의 계정(om_users · om_uid)을 같이 쓴다.
-- 글 본문 · 제목은 담지 않는다. 글의 열쇠(id)와 읽음 · 읽던 자리만.
-- 여러 번 돌려도 된다.
create sequence if not exists public.aav_v;
create table if not exists public.aav_rec (
  uid text not null references public.om_users(uid) on delete cascade,
  id  text not null,                 -- 글의 열쇠(제목 · 주소의 해시)
  r   boolean,                       -- 읽음
  ra  bigint not null default 0,     -- 읽음을 바꾼 때(ms)
  p   real,                          -- 읽던 자리(0 = 처음, 1 = 끝)
  pa  bigint not null default 0,     -- 마지막으로 읽던 때(ms)
  v   bigint not null,               -- 바뀐 차례. 기기는 받은 데까지만 기억하고 그 뒤만 받는다
  primary key (uid, id)
);
create index if not exists aav_rec_v on public.aav_rec(uid, v);
alter table public.aav_rec enable row level security;
revoke all on public.aav_rec from anon, authenticated;
revoke all on sequence public.aav_v from anon, authenticated;

-- 기기의 바뀐 기록을 받아 합치고(늦게 바꾼 쪽이 이긴다), p_since 뒤에 바뀐 것을 준다. 로그인 표가 끝났으면 null
create or replace function public.aav_sync(p_token text, p_since bigint, p_recs jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u text; soon bigint := (extract(epoch from now()) * 1000)::bigint + 60000;
begin
  u := om_uid(p_token);
  if u is null then return null; end if;
  if jsonb_array_length(p_recs) > 500 then raise exception '한 번에 500편까지'; end if;
  perform pg_advisory_xact_lock(hashtext('aav:' || u));
  insert into aav_rec as a (uid, id, r, ra, p, pa, v)
    select distinct on (x.id) u, x.id, x.r, least(coalesce(x.ra, 0), soon), x.p, least(coalesce(x.pa, 0), soon), nextval('aav_v')
      from jsonb_to_recordset(p_recs) as x(id text, r boolean, ra bigint, p real, pa bigint)
      where x.id ~ '^[a-z0-9]{2,24}$'
  on conflict (uid, id) do update set
    r  = case when excluded.ra > a.ra then excluded.r else a.r end,
    ra = greatest(a.ra, excluded.ra),
    p  = case when excluded.pa > a.pa then coalesce(excluded.p, a.p) else a.p end,
    pa = greatest(a.pa, excluded.pa),
    v  = excluded.v
  where excluded.ra > a.ra or excluded.pa > a.pa;
  if (select count(*) from aav_rec where uid = u) > 20000 then raise exception '기록이 너무 많다'; end if;
  return jsonb_build_object(
    'v', coalesce((select max(v) from aav_rec where uid = u), 0),
    'recs', coalesce((select jsonb_agg(jsonb_build_array(id, r, ra, p, pa) order by v) from aav_rec where uid = u and v > p_since), '[]'::jsonb));
end $$;
revoke all on function public.aav_sync(text, bigint, jsonb) from public;
grant execute on function public.aav_sync(text, bigint, jsonb) to anon, authenticated;
