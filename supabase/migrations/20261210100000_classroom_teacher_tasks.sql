-- 仕様書 v1.9 11章 B：学習教室と講師の課題
--
--   1. 組織の種類：clubs.org_type（club＝体操クラブ／classroom＝学習教室）
--   2. 講師：club_members.member_role = 'teacher'（users.role は club_admin のまま）。学習教室だけに置ける
--      一意の条件を「1人・1役割で生きている所属は1つ」に変え、1つの組織で管理者と講師を兼ねられるようにする。
--      ただし、1人が生きた所属を持てる組織は1つ（当面は1生徒1組織。管理者・講師も別の組織とは兼ねない）
--   3. 講師の課題：tasks に note（メモ、1,000字まで）・task_type（当面は report＝完了報告だけを作る）・
--      created_by_role を足す。出す相手は「全員」「学年」（target_grades）「生徒を選ぶ」（task_recipients）
--   4. 「見たよ」：user_tasks.seen_at・seen_by。講師が完了に付ける
--   5. 報酬：講師の課題は 10 コイン。配信タスク（講師の課題を含む）の報酬は 1 日 30 コインまで
--   6. RLS：講師は自教室の配信タスク・完了・記録の帯・生徒の名前と学年を読める。
--      コイン・自由登録・教科の内訳と内容（study_records）は読めない（ポリシーを足さない）
--   7. 学習教室の保護者同意（閲覧範囲 v4）。版を組織の種類ごとに持つ（体操クラブは v3 のまま）
--
-- 仕様書の［仮］のうち、ここでは作らないもの：4択クイズ（D）、教材ファイル（E）、Web Push（C）、
-- 押した直後10秒の「取り消す」、担当の表（講師が3人を超える教室が出てから）

------------------------------------------------------------------------------
-- 1. 組織の種類
------------------------------------------------------------------------------
alter table public.clubs add column org_type text not null default 'club'
  check (org_type in ('club', 'classroom'));
comment on column public.clubs.org_type is 'club = 体操クラブ、classroom = 学習教室。テーブル名は変えず、画面の呼び名を「クラブ」「教室」で切り替える。';

------------------------------------------------------------------------------
-- 2. 講師（組織の中の役割 teacher）
------------------------------------------------------------------------------
alter table public.club_members drop constraint club_members_member_role_check;
alter table public.club_members add constraint club_members_member_role_check
  check (member_role in ('student', 'club_admin', 'teacher'));

drop index public.club_members_one_live_membership;
-- 1人・1役割で、生きている所属（承認待ち・承認済み）は1つ
create unique index club_members_one_live_per_role
  on public.club_members (user_id, member_role) where status in ('pending', 'approved');

-- 講師は学習教室だけ・ロールは club_admin の利用者だけ。生きている所属は1つの組織の中だけ
create function private.club_members_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status not in ('pending', 'approved') then
    return new;
  end if;
  if new.member_role = 'teacher' then
    if (select c.org_type from public.clubs c where c.id = new.club_id) is distinct from 'classroom' then
      raise exception 'teacher_needs_classroom' using errcode = '23514';
    end if;
    if (select u.role from public.users u where u.id = new.user_id) is distinct from 'club_admin' then
      raise exception 'teacher_needs_staff_role' using errcode = '23514';
    end if;
  end if;
  if exists (
    select 1 from public.club_members cm
     where cm.user_id = new.user_id
       and cm.id <> new.id
       and cm.status in ('pending', 'approved')
       and cm.club_id <> new.club_id
  ) then
    raise exception 'other_club' using errcode = '23505';
  end if;
  return new;
end;
$$;
create trigger club_members_check
  before insert or update of club_id, user_id, member_role, status on public.club_members
  for each row execute function private.club_members_check();

-- 自分が講師として属している（承認済みの）学習教室
create function private.teacher_club_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cm.club_id
  from public.club_members cm
  join public.users u on u.id = cm.user_id
  join public.clubs c on c.id = cm.club_id
  where cm.user_id = (select auth.uid())
    and cm.member_role = 'teacher'
    and cm.status = 'approved'
    and u.role = 'club_admin'
    and c.org_type = 'classroom'
$$;

create function private.is_teacher_of(p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.teacher_club_ids() as c(id) where c.id = p_club_id)
$$;

------------------------------------------------------------------------------
-- 3. 講師の課題
------------------------------------------------------------------------------
alter table public.tasks
  add column note text check (note is null or char_length(note) between 1 and 1000),
  add column task_type text not null default 'report' check (task_type in ('report', 'quiz')),
  add column created_by_role text check (created_by_role is null or created_by_role in ('operator', 'teacher'));
comment on column public.tasks.note is '課題のメモ（1,000字まで）。ホームでは1行目だけを出し、課題の詳細で全文。';
comment on column public.tasks.task_type is 'report = 完了報告、quiz = 4択クイズ（後の段階で作る）';
comment on column public.tasks.created_by_role is '配信タスクを出した立場。operator = 運営、teacher = 教室の講師。自由登録は null';
update public.tasks set created_by_role = 'operator' where kind = 'assigned';

-- 生徒を選んで出したときの相手。行がない課題は「全員」か「学年」（target_grades）
create table public.task_recipients (
  task_id uuid not null references public.tasks (id) on delete cascade,
  student_id uuid not null references public.users (id) on delete cascade,
  club_id uuid not null references public.clubs (id) on delete restrict,
  primary key (task_id, student_id)
);
comment on table public.task_recipients is '生徒を選んで出した課題の相手。書き込みは create_assignment() だけ。';
create index task_recipients_student_idx on public.task_recipients (student_id);
create index task_recipients_club_idx on public.task_recipients (club_id);
alter table public.task_recipients enable row level security;
create policy task_recipients_select on public.task_recipients for select to authenticated
  using ((select private.is_operator()) or club_id in (select private.teacher_club_ids()));
revoke all on public.task_recipients from anon, authenticated;
grant select on public.task_recipients to authenticated;

-- 「見たよ」：講師が完了に付ける
alter table public.user_tasks
  add column seen_at timestamptz,
  add column seen_by uuid references public.users (id) on delete set null;
comment on column public.user_tasks.seen_at is '講師（または運営）が完了に「見たよ」を付けた時刻。mark_assignments_seen() だけが書く。';

-- 生徒の今日のタスクへの展開：生徒を選んだ課題は、選ばれた生徒だけ
do $$
declare
  d text := pg_get_functiondef('public.sync_today_tasks'::regproc);
  k text := E'            or (select u.grade from public.users u where u.id = v_uid) = any (t.target_grades))\n';
begin
  if position(k in d) = 0 then
    raise exception 'sync_today_tasks の形が想定と違います';
  end if;
  d := replace(d, k, k
    || E'       and (not exists (select 1 from public.task_recipients r where r.task_id = t.id)\n'
    || E'            or exists (select 1 from public.task_recipients r where r.task_id = t.id and r.student_id = v_uid))\n');
  execute d;
end $$;

-- 運営のアラート「配信タスクが未完了」：選ばれていない生徒には出さない
do $$
declare
  d text := pg_get_functiondef('private.generate_alerts'::regproc);
  k text := E'                  or (select u.grade from public.users u where u.id = s.user_id) = any (t.target_grades))\n';
begin
  if position(k in d) = 0 then
    raise exception 'generate_alerts の形が想定と違います';
  end if;
  d := replace(d, k, k
    || E'             and (not exists (select 1 from public.task_recipients r where r.task_id = t.id)\n'
    || E'                  or exists (select 1 from public.task_recipients r where r.task_id = t.id and r.student_id = s.user_id))\n');
  execute d;
end $$;

------------------------------------------------------------------------------
-- 4. 配信タスクの報酬は 1 日 30 コインまで
------------------------------------------------------------------------------
create function private.task_coin_room(p_student_id uuid, p_date date, p_reward integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_daily_cap constant integer := 30;
  v_granted integer;
begin
  if coalesce(p_reward, 0) <= 0 then
    return 0;
  end if;
  -- 同じ生徒の同じ日の完了が同時に来ても、上限を超えない
  perform pg_advisory_xact_lock(hashtext('task_coins:' || p_student_id::text || ':' || p_date::text));
  select coalesce(sum(ct.amount), 0) into v_granted
    from public.coin_transactions ct
   where ct.student_id = p_student_id and ct.granted_on = p_date and ct.reason = 'task_complete';
  return least(p_reward, greatest(0, c_daily_cap - v_granted));
end;
$$;
revoke all on function private.task_coin_room(uuid, date, integer) from public, anon, authenticated;

do $$
declare
  d text := pg_get_functiondef('private.complete_task_at'::regproc);
  k text := 'case when v_kind = ''free'' then 0 else coalesce(v_reward, 0) end';
begin
  if position(k in d) = 0 then
    raise exception 'complete_task_at の形が想定と違います';
  end if;
  d := replace(d, k, 'case when v_kind = ''free'' then 0 else private.task_coin_room(p_student_id, v_today, coalesce(v_reward, 0)) end');
  execute d;
end $$;

------------------------------------------------------------------------------
-- 5. RLS：講師が読めるもの（既存のポリシーに OR で足す）
------------------------------------------------------------------------------
create policy users_teacher_select on public.users for select to authenticated
  using (exists (
    select 1 from public.club_members cm
     where cm.user_id = users.id and cm.club_id in (select private.teacher_club_ids())
  ));
create policy club_members_teacher_select on public.club_members for select to authenticated
  using (club_id in (select private.teacher_club_ids()));
create policy tasks_teacher_select on public.tasks for select to authenticated
  using (kind = 'assigned' and club_id in (select private.teacher_club_ids()));
create policy user_tasks_teacher_select on public.user_tasks for select to authenticated
  using (
    not is_free
    and club_id in (select private.teacher_club_ids())
    and (select private.is_approved_student(user_tasks.club_id, user_tasks.student_id))
  );
create policy daily_activity_teacher_select on public.daily_activity for select to authenticated
  using (
    club_id in (select private.teacher_club_ids())
    and (select private.is_approved_student(daily_activity.club_id, daily_activity.student_id))
  );
create policy streaks_teacher_select on public.streaks for select to authenticated
  using (
    club_id in (select private.teacher_club_ids())
    and (select private.is_approved_student(streaks.club_id, streaks.student_id))
  );
create policy club_events_teacher_select on public.club_events for select to authenticated
  using (club_id in (select private.teacher_club_ids()));
create policy rest_ticket_uses_teacher_select on public.rest_ticket_uses for select to authenticated
  using (club_id in (select private.teacher_club_ids()));

------------------------------------------------------------------------------
-- 6. 課題を出す・終える・進捗を見る・「見たよ」を付ける（講師と運営）
------------------------------------------------------------------------------

-- 課題を出す。出す相手は、p_student_ids（生徒を選ぶ）か p_target_grades（学年）か、どちらもなし（全員）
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
  p_student_ids uuid[] default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_operator boolean := private.is_operator();
  v_id uuid;
  v_students uuid[] := (select array_agg(distinct s) from unnest(coalesce(p_student_ids, '{}'::uuid[])) as s);
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not (v_operator or private.is_teacher_of(p_club_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_students is not null and p_target_grades is not null then
    raise exception 'invalid_recipient' using errcode = '22023';
  end if;
  if v_students is not null and exists (
    select 1 from unnest(v_students) as s(id)
     where not exists (
       select 1 from public.club_members cm
        where cm.user_id = s.id and cm.club_id = p_club_id
          and cm.member_role = 'student' and cm.status in ('approved', 'pending')
     )
  ) then
    raise exception 'invalid_recipient' using errcode = '22023';
  end if;

  insert into public.tasks (
    club_id, kind, title, subject, note, task_type, starts_on, due_on, recurrence,
    estimated_minutes, reward_coins, target_grades, created_by, created_by_role
  ) values (
    p_club_id, 'assigned', btrim(p_title), p_subject, v_note, 'report',
    coalesce(p_starts_on, private.jst_today()), p_due_on, coalesce(p_recurrence, 'none'),
    p_estimated_minutes, 10, p_target_grades, v_uid,
    case when v_operator then 'operator' else 'teacher' end
  )
  returning id into v_id;

  if v_students is not null then
    insert into public.task_recipients (task_id, student_id, club_id)
    select v_id, s, p_club_id from unnest(v_students) as s;
  end if;
  return v_id;
end;
$$;

-- 課題を終える（配信をやめる）。今日以降の未完了の行は消し、完了の記録は残す
create function public.end_assignment(p_task_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task record;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  select t.club_id, t.kind, t.created_by_role into v_task from public.tasks t where t.id = p_task_id for update;
  if not found or v_task.kind <> 'assigned' then
    raise exception 'task_not_found';
  end if;
  -- 講師が終えられるのは、講師が出した課題だけ（運営の配信は運営が止める）
  if not (private.is_operator() or (private.is_teacher_of(v_task.club_id) and v_task.created_by_role = 'teacher')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.tasks set archived_at = coalesce(archived_at, now()) where id = p_task_id;
  delete from public.user_tasks
   where task_id = p_task_id and completed_at is null and task_date >= private.jst_today();
end;
$$;

-- 課題の一覧と、生徒×課題の進捗（画面 11・18）。終えた課題は30日まで
-- マス：くり返さない課題はその課題の完了（どの日でも）、くり返す課題は今日の行
create function public.assignment_board(p_club_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.jst_today();
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  if not (private.is_operator() or private.is_teacher_of(p_club_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'today', v_today,
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'subject', t.subject, 'note', t.note, 'task_type', t.task_type,
        'recurrence', t.recurrence, 'starts_on', t.starts_on, 'due_on', t.due_on,
        'estimated_minutes', t.estimated_minutes, 'target_grades', t.target_grades,
        'recipient_ids', (select coalesce(jsonb_agg(r.student_id), '[]'::jsonb) from public.task_recipients r where r.task_id = t.id),
        'created_by_role', t.created_by_role,
        'created_by_name', (select u.display_name from public.users u where u.id = t.created_by),
        'archived_at', t.archived_at, 'created_at', t.created_at
      ) order by t.created_at desc)
      from public.tasks t
      where t.club_id = p_club_id and t.kind = 'assigned' and t.drill_subject is null
        and (t.archived_at is null or t.archived_at > now() - interval '30 days')
    ), '[]'::jsonb),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.display_name, 'grade', u.grade)
                       order by u.grade nulls last, u.display_name)
      from public.club_members cm
      join public.users u on u.id = cm.user_id
      where cm.club_id = p_club_id and cm.member_role = 'student' and cm.status = 'approved'
    ), '[]'::jsonb),
    'cells', coalesce((
      select jsonb_agg(jsonb_build_object(
        'task_id', c.task_id, 'student_id', c.student_id, 'user_task_id', c.id,
        'task_date', c.task_date, 'completed_at', c.completed_at, 'seen_at', c.seen_at
      ))
      from (
        select distinct on (ut.task_id, ut.student_id) ut.*
          from public.user_tasks ut
          join public.tasks t on t.id = ut.task_id
         where ut.club_id = p_club_id and not ut.is_free and t.drill_subject is null
           and (t.archived_at is null or t.archived_at > now() - interval '30 days')
           and private.is_approved_student(ut.club_id, ut.student_id)
           and (t.recurrence = 'none' or ut.task_date = v_today)
         order by ut.task_id, ut.student_id, (ut.completed_at is null), ut.completed_at, ut.task_date desc
      ) c
    ), '[]'::jsonb)
  );
end;
$$;

-- 「見たよ」を付ける（1件でもまとめてでも）。付いたのは完了していて、まだ付いていない行だけ
create function public.mark_assignments_seen(p_user_task_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  update public.user_tasks ut
     set seen_at = now(), seen_by = v_uid
   where ut.id = any (coalesce(p_user_task_ids, '{}'::uuid[]))
     and ut.completed_at is not null
     and ut.seen_at is null
     and not ut.is_free
     and (private.is_operator() or private.is_teacher_of(ut.club_id));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 生徒のホーム：今日の課題の、出した講師・メモ・「見た」講師（本人の分だけ）
create function public.my_assignment_info(p_date date default null)
returns table (user_task_id uuid, note text, assigned_by text, seen_by text, seen_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select ut.id,
         t.note,
         case when t.created_by_role = 'teacher' then (select u.display_name from public.users u where u.id = t.created_by) end,
         (select u.display_name from public.users u where u.id = ut.seen_by),
         ut.seen_at
    from public.user_tasks ut
    join public.tasks t on t.id = ut.task_id
   where ut.student_id = (select auth.uid())
     and ut.task_date = coalesce(p_date, private.jst_today())
     and not ut.is_free
$$;

revoke all on function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[]) from public, anon, authenticated;
revoke all on function public.end_assignment(uuid) from public, anon, authenticated;
revoke all on function public.assignment_board(uuid) from public, anon, authenticated;
revoke all on function public.mark_assignments_seen(uuid[]) from public, anon, authenticated;
revoke all on function public.my_assignment_info(date) from public, anon, authenticated;
revoke all on function private.club_members_check() from public, anon, authenticated;
grant execute on function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[]) to authenticated;
grant execute on function public.end_assignment(uuid) to authenticated;
grant execute on function public.assignment_board(uuid) to authenticated;
grant execute on function public.mark_assignments_seen(uuid[]) to authenticated;
grant execute on function public.my_assignment_info(date) to authenticated;

------------------------------------------------------------------------------
-- 7. 保護者同意：版を組織の種類ごとに持つ。学習教室は v4
------------------------------------------------------------------------------
alter table public.consent_scope_versions add column org_type text not null default 'club'
  check (org_type in ('club', 'classroom'));
comment on column public.consent_scope_versions.org_type is 'この版を使う組織の種類。生徒には、所属する組織の種類の最新の版を見せる。';

insert into public.consent_scope_versions (version, summary, org_type) values
  (4, '学習教室の版。β版は ACE LABO が運営する。教室の講師は、自教室の生徒の課題の完了時刻・記録の帯と、クイズの課題の正誤・まちがえた問題を見られる。教室の管理者と講師は、教科の内訳・生徒が書いた内容・コインは見ない。ホーム画面に置いたアプリに、新しい課題と、本人がオンにした「今日まだ」の通知が届く。記録の削除は公式LINE または教室を通じて依頼できる。', 'classroom');

-- 同意の記録：所属する組織の種類の版だけ
drop policy parental_consents_insert on public.parental_consents;
create policy parental_consents_insert on public.parental_consents for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and (select private.my_role()) = 'student'
    and club_id in (select private.my_membership_club_ids())
    and exists (
      select 1 from public.consent_scope_versions v
       join public.clubs c on c.org_type = v.org_type
      where v.version = parental_consents.scope_version and c.id = parental_consents.club_id
    )
  );

-- 所属の承認：その組織の種類の最新の版への同意を求める
do $$
declare
  d text := pg_get_functiondef('public.review_membership(uuid, boolean)'::regprocedure);
  k text := '(select max(v.version) from public.consent_scope_versions v)';
begin
  if position(k in d) = 0 then
    raise exception 'review_membership の形が想定と違います';
  end if;
  d := replace(d, k, '(select max(v.version) from public.consent_scope_versions v'
    || ' join public.clubs c on c.org_type = v.org_type where c.id = v_member.club_id)');
  execute d;
end $$;
