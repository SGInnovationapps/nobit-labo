-- 仕様書 v2.0 12-3：予約配信とくり返し配信
--  - 予約：課題の配信日（tasks.starts_on）を先の日にできる。配信日まで生徒には届かない（これまでの sync_today_tasks のまま）。
--    配信の単位は日（JST 0:00）。時刻の指定はしない［仮］
--  - くり返し配信：「毎週 月・木に出して、期限は出した日から6日後」のように、決めた曜日ごとに新しい課題を1つずつ出す。
--    くり返しの元（ひな形）は tasks.repeat_weekdays を持つ行で、生徒には届かない。ひな形の due_on は「くり返しを終える日」（なしは終えるまで）。
--    その日の分は private.run_repeat_assignments が作る（毎日 JST 0:00 の定期処理。定期処理がない環境でも、
--    生徒がホームを開いたとき・講師が課題の画面を開いたときに、その組織の分を作る）
--  - これまでの「くり返し（毎日・平日・毎週）」は、同じ課題を毎日（その曜日に）出し直すもので、そのまま残す

------------------------------------------------------------------------------
-- 1. ひな形と、ひな形から作った課題
------------------------------------------------------------------------------
alter table public.tasks
  add column repeat_weekdays smallint[],
  add column repeat_due_days smallint,
  add column repeat_parent_id uuid references public.tasks (id) on delete set null;
comment on column public.tasks.repeat_weekdays is 'くり返し配信のひな形：出す曜日（ISO 1=月〜7=日）。null はひな形ではない（仕様書 v2.0 12-3）';
comment on column public.tasks.repeat_due_days is 'くり返し配信のひな形：期限は出した日から何日後か（0＝その日）';
comment on column public.tasks.repeat_parent_id is 'くり返し配信で作った課題のひな形';
alter table public.tasks add constraint tasks_repeat_shape check (
  (repeat_weekdays is null and repeat_due_days is null)
  or (
    kind = 'assigned' and recurrence = 'none' and repeat_parent_id is null
    and cardinality(repeat_weekdays) between 1 and 7
    and repeat_weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
    and repeat_due_days between 0 and 13
  )
);
-- 同じひな形から、同じ日に2つ作らない（定期処理と生徒の同期が重なっても1つ）
create unique index tasks_repeat_once on public.tasks (repeat_parent_id, starts_on) where repeat_parent_id is not null;
create index tasks_repeat_templates on public.tasks (club_id) where repeat_weekdays is not null and archived_at is null;

------------------------------------------------------------------------------
-- 2. その日の分を作る
------------------------------------------------------------------------------
create function private.run_repeat_assignments(p_date date, p_club_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.tasks;
  v_id uuid;
  v_count integer := 0;
begin
  for r in
    select t.* from public.tasks t
     where t.repeat_weekdays is not null
       and t.archived_at is null
       and (p_club_id is null or t.club_id = p_club_id)
       and t.starts_on <= p_date
       and (t.due_on is null or p_date <= t.due_on)
       and extract(isodow from p_date)::smallint = any (t.repeat_weekdays)
       and not exists (select 1 from public.tasks c where c.repeat_parent_id = t.id and c.starts_on = p_date)
     order by t.created_at
  loop
    v_id := null;
    insert into public.tasks (
      club_id, kind, title, subject, note, task_type, starts_on, due_on, recurrence,
      estimated_minutes, reward_coins, target_grades, created_by, created_by_role,
      quiz_category, quiz_total, quiz_categories, quiz_range_id, quiz_order, quiz_pass_rate,
      material_id, repeat_parent_id
    ) values (
      r.club_id, 'assigned',
      -- 週ごとの課題を見分けられるよう、題名に出した日を付ける（60字まで）
      left(r.title, 54) || ' ' || to_char(p_date, 'FMMM/FMDD'),
      r.subject, r.note, r.task_type, p_date, p_date + r.repeat_due_days, 'none',
      r.estimated_minutes, r.reward_coins, r.target_grades, r.created_by, r.created_by_role,
      r.quiz_category, r.quiz_total, r.quiz_categories, r.quiz_range_id, r.quiz_order, r.quiz_pass_rate,
      r.material_id, r.id
    )
    on conflict (repeat_parent_id, starts_on) where repeat_parent_id is not null do nothing
    returning id into v_id;
    continue when v_id is null;

    insert into public.task_recipients (task_id, student_id, club_id)
    select v_id, x.student_id, x.club_id from public.task_recipients x where x.task_id = r.id;
    insert into public.task_questions (task_id, question_id, position, club_id)
    select v_id, x.question_id, x.position, x.club_id from public.task_questions x where x.task_id = r.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.run_repeat_assignments(date, uuid) from public, anon, authenticated;

-- 講師・運営が課題の画面を開いたとき（定期処理がまだ動いていなくても、今日の分を出す）
create function public.sync_repeat_assignments(p_club_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  if not (private.is_operator() or private.is_teacher_of(p_club_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return private.run_repeat_assignments(private.jst_today(), p_club_id);
end;
$$;
revoke all on function public.sync_repeat_assignments(uuid) from public, anon, authenticated;
grant execute on function public.sync_repeat_assignments(uuid) to authenticated;

------------------------------------------------------------------------------
-- 3. 生徒の今日のタスク：ひな形は届けず、その日の分を先に作る
------------------------------------------------------------------------------
do $$
declare
  d text := pg_get_functiondef('public.sync_today_tasks'::regproc);
  k1 text := E'       and t.archived_at is null\n';
  k2 text := E'  with due as (\n';
begin
  if position(k1 in d) = 0 or position(k2 in d) = 0 then
    raise exception 'sync_today_tasks の形が想定と違います';
  end if;
  d := replace(d, k1, k1 || E'       and t.repeat_weekdays is null\n');
  d := replace(d, k2, E'  perform private.run_repeat_assignments(v_today, v_club_id);\n\n' || k2);
  execute d;
end $$;

-- 運営のアラート「配信タスクが未完了」：ひな形は数えない
do $$
declare
  d text := pg_get_functiondef('private.generate_alerts'::regproc);
  k text := E'where t.club_id = s.club_id and t.kind = ''assigned'' and t.recurrence = ''none''\n';
begin
  if position(k in d) = 0 then
    raise exception 'generate_alerts の形が想定と違います';
  end if;
  execute replace(d, k, E'where t.club_id = s.club_id and t.kind = ''assigned'' and t.recurrence = ''none'' and t.repeat_weekdays is null\n');
end $$;

------------------------------------------------------------------------------
-- 4. 課題を出す：配信日（予約）とくり返し配信
------------------------------------------------------------------------------
drop function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint, text[], uuid, text, smallint, uuid);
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
  p_material_id uuid default null,
  p_repeat_weekdays smallint[] default null,
  p_repeat_due_days smallint default null,
  p_repeat_until date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_today date := private.jst_today();
  v_starts date := coalesce(p_starts_on, private.jst_today());
  v_days smallint[];
begin
  -- 配信日は今日から（予約は先の日）
  if v_starts < v_today then
    raise exception 'invalid_starts_on' using errcode = '22023';
  end if;
  if p_repeat_weekdays is not null then
    v_days := (select array_agg(distinct d order by d) from unnest(p_repeat_weekdays) as d);
    if v_days is null
       or exists (select 1 from unnest(v_days) as d where d not between 1 and 7)
       or coalesce(p_recurrence, 'none') <> 'none'
       or p_repeat_due_days is null or p_repeat_due_days not between 0 and 13
       or (p_repeat_until is not null and p_repeat_until < v_starts) then
      raise exception 'invalid_repeat' using errcode = '22023';
    end if;
  elsif p_repeat_due_days is not null or p_repeat_until is not null then
    raise exception 'invalid_repeat' using errcode = '22023';
  end if;
  -- 添えられるのは、棚に出ている（上げ終えて、しまっていない）この教室の教材か運営の教材
  if p_material_id is not null and not exists (
    select 1 from public.materials m
     where m.id = p_material_id and m.uploaded_at is not null and m.archived_at is null
       and (m.club_id is null or m.club_id = p_club_id)
  ) then
    raise exception 'invalid_material' using errcode = '22023';
  end if;

  v_id := private.create_assignment_core(
    p_club_id, p_title, p_subject, p_note, v_starts,
    -- ひな形の期限は「くり返しを終える日」
    case when v_days is not null then p_repeat_until else p_due_on end,
    p_recurrence, p_estimated_minutes, p_target_grades, p_student_ids, p_task_type, p_question_ids,
    p_quiz_category, p_quiz_total, p_quiz_categories, p_quiz_range_id, p_quiz_order, p_quiz_pass_rate);

  if p_material_id is not null or v_days is not null then
    update public.tasks
       set material_id = p_material_id, repeat_weekdays = v_days, repeat_due_days = p_repeat_due_days
     where id = v_id;
  end if;
  -- 今日が出す曜日なら、今日の分をすぐ作る
  if v_days is not null then
    perform private.run_repeat_assignments(v_today, p_club_id);
  end if;
  return v_id;
end;
$$;
revoke all on function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint, text[], uuid, text, smallint, uuid, smallint[], smallint, date) from public, anon, authenticated;
grant execute on function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint, text[], uuid, text, smallint, uuid, smallint[], smallint, date) to authenticated;

------------------------------------------------------------------------------
-- 5. 課題の一覧：くり返しの曜日・期限・ひな形
------------------------------------------------------------------------------
do $$
declare
  d text := pg_get_functiondef('public.assignment_board(uuid)'::regprocedure);
  k text := E'''material_id'', t.material_id,';
begin
  if position(k in d) = 0 then
    raise exception 'assignment_board の形が想定と違います';
  end if;
  execute replace(d, k,
    E'''repeat_weekdays'', t.repeat_weekdays, ''repeat_due_days'', t.repeat_due_days, ''repeat_parent_id'', t.repeat_parent_id,\n        ' || k);
end $$;

------------------------------------------------------------------------------
-- 6. 毎日 JST 0:00（UTC 15:00）に、その日の分を作る
------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname = 'nobit-repeat-assignments';
    perform cron.schedule('nobit-repeat-assignments', '0 15 * * *', 'select private.run_repeat_assignments(private.jst_today())');
  else
    raise notice 'pg_cron が使えないため、くり返し配信の定期処理の登録を飛ばしました（生徒・講師が開いたときに作ります）';
  end if;
end;
$$;
