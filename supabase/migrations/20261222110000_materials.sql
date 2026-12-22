-- 仕様書 v2.0 12-2：PDF 教材の配信
--  - 教材の棚（materials）：講師は自分の教室に、運営は全組織で使える教材（club_id なし）を登録する。PDF だけ・10MB まで
--  - ファイルは Storage の非公開のバケット materials に「組織 ID（運営の教材は common）/教材 ID.pdf」で置く
--    登録の流れ：create_material（行を作り、置き場所を返す）→ 画面が Storage に上げる → finish_material（置けたことを確かめて棚に出す）
--  - 課題（完了報告・クイズのどちらにも）に1つ添えられる（tasks.material_id）
--  - 生徒は課題の詳細から開く（open_material）。開いた時刻と最後に見たページを material_views に残し、講師の進捗表に「開いた」と出す
--    開いただけでは学習の記録にしない（記録になるのは課題の完了か、クイズを解き終えたとき）
--  - ダウンロード・印刷は教材ごとに許可（初期値は不可）。画面にボタンを出すかどうかの区別で、表示用のリンクから保存することは防げない

------------------------------------------------------------------------------
-- 1. 教材の棚
------------------------------------------------------------------------------
create table public.materials (
  id                  uuid primary key default gen_random_uuid(),
  club_id             uuid references public.clubs (id) on delete cascade,
  title               text not null check (char_length(btrim(title)) between 1 and 60),
  subject             text check (subject in ('英語', '数学', '国語', '理科', '社会')),
  storage_path        text not null unique,
  file_size           integer check (file_size between 1 and 10485760),
  allow_download      boolean not null default false,
  rights_confirmed_at timestamptz not null,
  created_by          uuid references public.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  uploaded_at         timestamptz,
  archived_at         timestamptz
);
comment on table public.materials is '教材の棚（仕様書 v2.0 12-2）。club_id がないものは運営の教材で、全組織で使える。uploaded_at が入るまで棚に出さない';
create index materials_club_idx on public.materials (club_id, created_at desc);
alter table public.materials enable row level security;
-- 読めるのは運営と、その教室の講師（運営の教材はどの講師も）。生徒は open_material から
create policy materials_select on public.materials for select to authenticated
  using (
    private.is_operator()
    or (club_id is null and exists (select 1 from private.teacher_club_ids()))
    or club_id in (select private.teacher_club_ids())
  );
revoke all on public.materials from anon, authenticated;
grant select on public.materials to authenticated;

------------------------------------------------------------------------------
-- 2. 課題に添える
------------------------------------------------------------------------------
alter table public.tasks
  add column material_id uuid references public.materials (id) on delete set null;
create index tasks_material_idx on public.tasks (material_id) where material_id is not null;

------------------------------------------------------------------------------
-- 3. 開いた記録（課題×生徒で1行）
------------------------------------------------------------------------------
create table public.material_views (
  task_id         uuid not null references public.tasks (id) on delete cascade,
  student_id      uuid not null references public.users (id) on delete cascade,
  material_id     uuid not null references public.materials (id) on delete cascade,
  club_id         uuid not null references public.clubs (id) on delete cascade,
  first_opened_at timestamptz not null default now(),
  last_opened_at  timestamptz not null default now(),
  open_count      integer not null default 1,
  last_page       integer check (last_page >= 1),
  page_count      integer check (page_count >= 1),
  primary key (task_id, student_id)
);
comment on table public.material_views is '教材を開いた記録（仕様書 v2.0 12-2）。学習の記録ではない';
create index material_views_club_idx on public.material_views (club_id);
alter table public.material_views enable row level security;
create policy material_views_select on public.material_views for select to authenticated
  using (private.is_operator() or private.is_teacher_of(club_id));
revoke all on public.material_views from anon, authenticated;
grant select on public.material_views to authenticated;

------------------------------------------------------------------------------
-- 4. 判定（Storage の RLS からも使う）
------------------------------------------------------------------------------
-- 教材を管理できるか：運営はすべて、講師は自分の教室の教材
create function private.can_manage_material(p_material public.materials)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_operator()
      or (p_material.club_id is not null and private.is_teacher_of(p_material.club_id))
$$;
revoke all on function private.can_manage_material(public.materials) from public, anon, authenticated;

-- Storage に上げてよいか：自分が作った、まだ上げていない教材の置き場所だけ
create function private.can_upload_material(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.materials m
     where m.storage_path = p_name
       and m.created_by = (select auth.uid())
       and m.uploaded_at is null
       and m.archived_at is null
  )
$$;

-- Storage から読んでよいか：管理できる人と、その教材が添えられた課題が届いている生徒
create function private.can_read_material(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.materials m
     where m.storage_path = p_name
       and (
         private.is_operator()
         or (m.club_id is null and exists (select 1 from private.teacher_club_ids()))
         or (m.club_id is not null and private.is_teacher_of(m.club_id))
         or exists (
           select 1 from public.user_tasks ut
             join public.tasks t on t.id = ut.task_id
            where t.material_id = m.id
              and ut.student_id = (select auth.uid())
         )
       )
  )
$$;
revoke all on function private.can_upload_material(text) from public, anon;
revoke all on function private.can_read_material(text) from public, anon;
grant execute on function private.can_upload_material(text) to authenticated;
grant execute on function private.can_read_material(text) to authenticated;

------------------------------------------------------------------------------
-- 5. Storage：非公開のバケットと、上げる・読む権限（Storage がある環境だけ）
------------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage がないため、教材のバケットは作りません';
    return;
  end if;
  -- Storage の版によって列がそろっていないことがあるため、ある列だけ入れる
  -- （public・file_size_limit・allowed_mime_types は Storage 側のマイグレーションで足される列）
  insert into storage.buckets (id, name) values ('materials', 'materials') on conflict (id) do nothing;
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'public') then
    execute $q$update storage.buckets set public = false where id = 'materials'$q$;
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    execute $q$update storage.buckets set file_size_limit = 10485760 where id = 'materials'$q$;
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
    execute $q$update storage.buckets set allowed_mime_types = array['application/pdf'] where id = 'materials'$q$;
  end if;

  execute $p$create policy materials_upload on storage.objects for insert to authenticated
    with check (bucket_id = 'materials' and private.can_upload_material(name))$p$;
  execute $p$create policy materials_read on storage.objects for select to authenticated
    using (bucket_id = 'materials' and private.can_read_material(name))$p$;
end $$;

------------------------------------------------------------------------------
-- 6. 教材の登録・変更・しまう
------------------------------------------------------------------------------
-- 行を作り、置き場所を返す。著作権の確認（自作か、配信の許諾がある）を取ってから
create function public.create_material(
  p_club_id uuid,
  p_title text,
  p_subject text default null,
  p_allow_download boolean default false,
  p_rights_confirmed boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  -- 運営の教材（全組織で使える）は運営だけ。教室の教材はその教室の講師か運営
  if p_club_id is null then
    if not private.is_operator() then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  elsif not (private.is_operator() or private.is_teacher_of(p_club_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not coalesce(p_rights_confirmed, false) then
    raise exception 'rights_not_confirmed' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 60
     or (p_subject is not null and p_subject not in ('英語', '数学', '国語', '理科', '社会')) then
    raise exception 'invalid_material' using errcode = '22023';
  end if;

  v_path := coalesce(p_club_id::text, 'common') || '/' || v_id::text || '.pdf';
  insert into public.materials (id, club_id, title, subject, storage_path, allow_download, rights_confirmed_at, created_by)
  values (v_id, p_club_id, btrim(p_title), p_subject, v_path, coalesce(p_allow_download, false), now(), v_uid);
  return jsonb_build_object('id', v_id, 'path', v_path);
end;
$$;
revoke all on function public.create_material(uuid, text, text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.create_material(uuid, text, text, boolean, boolean) to authenticated;

-- Storage に置けたことを確かめて、棚に出す
create function public.finish_material(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.materials;
  v_size bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_m from public.materials m where m.id = p_id;
  if not found or v_m.created_by is distinct from (select auth.uid()) or not private.can_manage_material(v_m) then
    raise exception 'material_not_found' using errcode = '22023';
  end if;
  if v_m.uploaded_at is not null then
    return;
  end if;
  select coalesce((o.metadata ->> 'size')::bigint, 0) into v_size
    from storage.objects o
   where o.bucket_id = 'materials' and o.name = v_m.storage_path;
  if not found then
    raise exception 'file_missing' using errcode = '22023';
  end if;
  if v_size > 10485760 then
    raise exception 'file_too_large' using errcode = '22023';
  end if;
  update public.materials
     set uploaded_at = now(), updated_at = now(), file_size = nullif(v_size, 0)::integer
   where id = p_id;
end;
$$;
revoke all on function public.finish_material(uuid) from public, anon, authenticated;
grant execute on function public.finish_material(uuid) to authenticated;

-- 名前・教科・ダウンロードと印刷の許可を変える
create function public.update_material(p_id uuid, p_title text, p_subject text, p_allow_download boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.materials;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_m from public.materials m where m.id = p_id and m.archived_at is null;
  if not found then
    raise exception 'material_not_found' using errcode = '22023';
  end if;
  if not private.can_manage_material(v_m) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 60
     or (p_subject is not null and p_subject not in ('英語', '数学', '国語', '理科', '社会')) then
    raise exception 'invalid_material' using errcode = '22023';
  end if;
  update public.materials
     set title = btrim(p_title), subject = p_subject, allow_download = coalesce(p_allow_download, false), updated_at = now()
   where id = p_id;
end;
$$;
revoke all on function public.update_material(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.update_material(uuid, text, text, boolean) to authenticated;

-- 棚からしまう。すでに添えた課題からは、そのまま開ける
create function public.archive_material(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.materials;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_m from public.materials m where m.id = p_id and m.archived_at is null;
  if not found then
    raise exception 'material_not_found' using errcode = '22023';
  end if;
  if not private.can_manage_material(v_m) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.materials set archived_at = now(), updated_at = now() where id = p_id;
end;
$$;
revoke all on function public.archive_material(uuid) from public, anon, authenticated;
grant execute on function public.archive_material(uuid) to authenticated;

------------------------------------------------------------------------------
-- 7. 課題を出す：教材を添える
--    前の段階の create_assignment を private に移して中身として使い、教材の確かめと添付だけを足す
------------------------------------------------------------------------------
alter function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint, text[], uuid, text, smallint)
  set schema private;
alter function private.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint, text[], uuid, text, smallint)
  rename to create_assignment_core;
revoke all on function private.create_assignment_core(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint, text[], uuid, text, smallint) from public, anon, authenticated;

create function public.create_assignment(
  p_club_id uuid,
  p_title text,
  p_subject text,
  p_note text default null,
  p_starts_on date default null,
  p_due_on date default null,
  p_recurrence text default 'none',
  p_estimated_minutes integer default null,
  p_target_grades smallint[] default null,
  p_student_ids uuid[] default null,
  p_task_type text default 'report',
  p_question_ids text[] default null,
  p_quiz_category text default null,
  p_quiz_total smallint default null,
  p_quiz_categories text[] default null,
  p_quiz_range_id uuid default null,
  p_quiz_order text default null,
  p_quiz_pass_rate smallint default null,
  p_material_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- 添えられるのは、棚に出ている（上げ終えて、しまっていない）この教室の教材か運営の教材
  if p_material_id is not null and not exists (
    select 1 from public.materials m
     where m.id = p_material_id and m.uploaded_at is not null and m.archived_at is null
       and (m.club_id is null or m.club_id = p_club_id)
  ) then
    raise exception 'invalid_material' using errcode = '22023';
  end if;
  v_id := private.create_assignment_core(
    p_club_id, p_title, p_subject, p_note, p_starts_on, p_due_on, p_recurrence, p_estimated_minutes,
    p_target_grades, p_student_ids, p_task_type, p_question_ids, p_quiz_category, p_quiz_total,
    p_quiz_categories, p_quiz_range_id, p_quiz_order, p_quiz_pass_rate);
  if p_material_id is not null then
    update public.tasks set material_id = p_material_id where id = v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint, text[], uuid, text, smallint, uuid) from public, anon, authenticated;
grant execute on function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint, text[], uuid, text, smallint, uuid) to authenticated;

------------------------------------------------------------------------------
-- 8. 生徒：教材を開く・見たページを残す
------------------------------------------------------------------------------
create function public.open_material(p_user_task_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ut public.user_tasks;
  v_m public.materials;
  v_view public.material_views;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_ut from public.user_tasks ut where ut.id = p_user_task_id and ut.student_id = v_uid;
  if not found then
    raise exception 'task_not_found' using errcode = '22023';
  end if;
  select m.* into v_m
    from public.tasks t join public.materials m on m.id = t.material_id
   where t.id = v_ut.task_id and m.uploaded_at is not null;
  if not found then
    raise exception 'material_not_found' using errcode = '22023';
  end if;

  insert into public.material_views as v (task_id, student_id, material_id, club_id)
  values (v_ut.task_id, v_uid, v_m.id, v_ut.club_id)
  on conflict (task_id, student_id) do update
    set last_opened_at = now(), open_count = v.open_count + 1, material_id = excluded.material_id
  returning * into v_view;

  return jsonb_build_object(
    'material_id', v_m.id,
    'title', v_m.title,
    'path', v_m.storage_path,
    'allow_download', v_m.allow_download,
    'last_page', v_view.last_page
  );
end;
$$;
revoke all on function public.open_material(uuid) from public, anon, authenticated;
grant execute on function public.open_material(uuid) to authenticated;

create function public.note_material_page(p_user_task_id uuid, p_page integer, p_page_count integer default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  update public.material_views v
     set last_page = greatest(1, least(p_page, coalesce(p_page_count, p_page), 10000)),
         page_count = coalesce(least(p_page_count, 10000), v.page_count)
    from public.user_tasks ut
   where ut.id = p_user_task_id and ut.student_id = v_uid
     and v.task_id = ut.task_id and v.student_id = v_uid
     and p_page >= 1;
end;
$$;
revoke all on function public.note_material_page(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.note_material_page(uuid, integer, integer) to authenticated;

------------------------------------------------------------------------------
-- 9. 生徒のホーム：課題に添えた教材
------------------------------------------------------------------------------
drop function public.my_assignment_info(date);
create function public.my_assignment_info(p_date date default null)
returns table (
  user_task_id uuid, note text, assigned_by text, seen_by text, seen_at timestamptz, task_type text, quiz_count integer,
  material_id uuid, material_title text, material_allow_download boolean, material_opened_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select ut.id,
         t.note,
         case when t.created_by_role = 'teacher' then (select u.display_name from public.users u where u.id = t.created_by) end,
         (select u.display_name from public.users u where u.id = ut.seen_by),
         ut.seen_at,
         t.task_type,
         case when t.task_type = 'quiz' then coalesce(t.quiz_total, (select count(*)::int from public.task_questions tq where tq.task_id = t.id)) end,
         m.id,
         m.title,
         m.allow_download,
         (select v.first_opened_at from public.material_views v where v.task_id = t.id and v.student_id = ut.student_id)
    from public.user_tasks ut
    join public.tasks t on t.id = ut.task_id
    left join public.materials m on m.id = t.material_id and m.uploaded_at is not null
   where ut.student_id = (select auth.uid())
     and ut.task_date = coalesce(p_date, private.jst_today())
     and not ut.is_free
$$;
revoke all on function public.my_assignment_info(date) from public, anon, authenticated;
grant execute on function public.my_assignment_info(date) to authenticated;

------------------------------------------------------------------------------
-- 10. 進捗の表：添えた教材と「開いた」
------------------------------------------------------------------------------
do $$
declare
  d text := pg_get_functiondef('public.assignment_board(uuid)'::regprocedure);
  k1 text := E'''quiz_categories'', t.quiz_categories, ''quiz_order'', t.quiz_order, ''quiz_pass_rate'', t.quiz_pass_rate,\n';
  k2 text := E'''completed_at'', c.completed_at, ''seen_at'', c.seen_at,\n';
begin
  if position(k1 in d) = 0 or position(k2 in d) = 0 then
    raise exception 'assignment_board の形が想定と違います';
  end if;
  d := replace(d, k1, k1
    || E'        ''material_id'', t.material_id, ''material_title'', (select m.title from public.materials m where m.id = t.material_id),\n');
  d := replace(d, k2, k2
    || E'        ''material_opened_at'', (select v.first_opened_at from public.material_views v where v.task_id = c.task_id and v.student_id = c.student_id),\n'
    || E'        ''material_last_page'', (select v.last_page from public.material_views v where v.task_id = c.task_id and v.student_id = c.student_id),\n');
  execute d;
end $$;
