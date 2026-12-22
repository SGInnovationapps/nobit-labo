-- 仕様書 v2.0 12-1：範囲指定クイズ
--
--   1. 範囲（quiz_ranges）：講師が教科と単元（複数）に名前を付けて保存し、何度も使う（例：2学期期末 理科）
--   2. 課題：おまかせのクイズに、単元を複数（tasks.quiz_categories）、出し方（quiz_order：random／missed_first）、
--      合格ライン（quiz_pass_rate：60／80、なしは null）を持たせる。範囲から出したときは quiz_range_id も残す
--      （単元は課題を出したときの写しを使う。あとで範囲を直しても、出した課題は変わらない）
--   3. 出し方「まちがえた問題を先に」：生徒が最後に答えたときにまちがえていた問題を先に出し、残りはランダム
--   4. 合格ライン：届いたら課題の完了。届かなかったら課題は完了にせず、解いた分は教科の記録にする（何度でもやり直せる）
--   5. 復習クイズ：講師が、生徒がまちがえた問題だけで、その生徒にだけ新しいクイズの課題を出す
--   6. 結果：前回より正解が増えたかを返す（「前回より＋2問」）
--
-- 前の段階の「単元を1つ（quiz_category）」のおまかせは、そのまま動く（quiz_categories が null なら quiz_category を使う）。

------------------------------------------------------------------------------
-- 1. 範囲
------------------------------------------------------------------------------
create table public.quiz_ranges (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  subject text not null check (subject in ('英語', '数学', '国語', '理科', '社会')),
  categories text[] not null check (cardinality(categories) between 1 and 30),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
comment on table public.quiz_ranges is '講師が保存したクイズの範囲（教科と単元）。書き込みは save_quiz_range() / archive_quiz_range() だけ。';
create unique index quiz_ranges_name_key on public.quiz_ranges (club_id, name) where archived_at is null;
create index quiz_ranges_club_idx on public.quiz_ranges (club_id, subject);
alter table public.quiz_ranges enable row level security;
create policy quiz_ranges_select on public.quiz_ranges for select to authenticated
  using ((select private.is_operator()) or club_id in (select private.teacher_club_ids()));
revoke all on public.quiz_ranges from anon, authenticated;
grant select on public.quiz_ranges to authenticated;

-- 単元をそろえる：前後の空白を取り、空と重複を除き、並びは最初に出た順
create function private.clean_categories(p text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array_agg(x.c order by x.n)
    from (
      select btrim(s.c) as c, min(s.n) as n
        from unnest(p) with ordinality as s(c, n)
       where s.c is not null and btrim(s.c) <> ''
       group by btrim(s.c)
    ) x
$$;
revoke all on function private.clean_categories(text[]) from public, anon, authenticated;

-- 範囲を保存する（p_id があれば直す）
create function public.save_quiz_range(p_club_id uuid, p_id uuid, p_name text, p_subject text, p_categories text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_cats text[] := private.clean_categories(p_categories);
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not (private.is_operator() or private.is_teacher_of(p_club_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 40 or v_cats is null or cardinality(v_cats) > 30
     or exists (select 1 from unnest(v_cats) as c where char_length(c) > 60) then
    raise exception 'invalid_range' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.quiz_ranges r
     where r.club_id = p_club_id and r.name = v_name and r.archived_at is null and r.id is distinct from p_id
  ) then
    raise exception 'duplicate_name' using errcode = '23505';
  end if;

  if p_id is null then
    insert into public.quiz_ranges (club_id, name, subject, categories, created_by)
    values (p_club_id, v_name, p_subject, v_cats, v_uid)
    returning id into v_id;
  else
    update public.quiz_ranges
       set name = v_name, subject = p_subject, categories = v_cats, updated_at = now()
     where id = p_id and club_id = p_club_id and archived_at is null
    returning id into v_id;
    if v_id is null then
      raise exception 'range_not_found';
    end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.save_quiz_range(uuid, uuid, text, text, text[]) from public, anon, authenticated;
grant execute on function public.save_quiz_range(uuid, uuid, text, text, text[]) to authenticated;

-- 範囲を使わなくする（出した課題はそのまま）
create function public.archive_quiz_range(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  select r.club_id into v_club_id from public.quiz_ranges r where r.id = p_id and r.archived_at is null;
  if not found then
    raise exception 'range_not_found';
  end if;
  if not (private.is_operator() or private.is_teacher_of(v_club_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.quiz_ranges set archived_at = now(), updated_at = now() where id = p_id;
end;
$$;
revoke all on function public.archive_quiz_range(uuid) from public, anon, authenticated;
grant execute on function public.archive_quiz_range(uuid) to authenticated;

------------------------------------------------------------------------------
-- 2. 課題の列
------------------------------------------------------------------------------
alter table public.tasks
  add column quiz_categories text[] check (quiz_categories is null or cardinality(quiz_categories) between 1 and 30),
  add column quiz_range_id uuid references public.quiz_ranges (id) on delete set null,
  add column quiz_order text check (quiz_order is null or quiz_order in ('random', 'missed_first')),
  add column quiz_pass_rate smallint check (quiz_pass_rate is null or quiz_pass_rate in (60, 80));
comment on column public.tasks.quiz_categories is 'おまかせのクイズの単元（複数）。出したときの写し。null なら quiz_category（前の段階）か、教科のすべての単元';
comment on column public.tasks.quiz_range_id is 'この課題を出したときに使った範囲（参考。単元は quiz_categories の写しを使う）';
comment on column public.tasks.quiz_order is 'おまかせのクイズの出し方。random＝ランダム、missed_first＝まちがえた問題を先に。問題を選んだクイズは null（選んだ順）';
comment on column public.tasks.quiz_pass_rate is '合格ライン（％）。null は合格ラインなし（全問に答えたら完了）';

alter table public.tasks drop constraint tasks_quiz_fields;
alter table public.tasks add constraint tasks_quiz_fields check (
  task_type = 'quiz'
  or (quiz_category is null and quiz_total is null and quiz_categories is null and quiz_range_id is null
      and quiz_order is null and quiz_pass_rate is null)
);

------------------------------------------------------------------------------
-- 3. 出せる問題（単元を複数）と、出す順
------------------------------------------------------------------------------
create function private.quiz_pool_in(p_club_id uuid, p_subject text, p_categories text[], p_grade_max smallint)
returns table (question_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select q.id
    from public.questions q
   where q.active and q.subject = p_subject
     and (q.owner_club_id is null or q.owner_club_id = p_club_id)
     and (p_categories is null or q.category = any (p_categories))
     -- 単元を決めていないときは、共通の問題バンクは生徒の学年までにする
     and (p_categories is not null or q.owner_club_id is not null or p_grade_max is null or q.grade <= p_grade_max)
$$;
revoke all on function private.quiz_pool_in(uuid, text, text[], smallint) from public, anon, authenticated;

-- 生徒が最後に答えたときにまちがえていた問題か
create function private.last_missed(p_student_id uuid, p_question_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select not da.correct
      from public.drill_answers da
     where da.student_id = p_student_id and da.question_id = p_question_id
     order by da.answered_at desc, da.id desc
     limit 1
  ), false)
$$;
revoke all on function private.last_missed(uuid, text) from public, anon, authenticated;

-- 始める（続きがあれば続きから）。v1.9 の start_quiz に、単元の複数・出し方・前回の正解数を足す
create or replace function public.start_quiz(p_user_task_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_club_id uuid;
  v_t record;
  v_ids text[];
  v_grade_max smallint;
  v_cats text[];
  v_session public.drill_sessions;
  v_prev integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  v_club_id := private.my_usable_club_id();
  if v_club_id is null then
    raise exception 'not_approved_student';
  end if;

  select ut.id, ut.club_id, ut.completed_at, ut.task_date, t.id as task_id, t.title, t.subject, t.task_type,
         t.quiz_category, t.quiz_categories, t.quiz_total, t.quiz_order, t.quiz_pass_rate
    into v_t
    from public.user_tasks ut
    join public.tasks t on t.id = ut.task_id
   where ut.id = p_user_task_id and ut.student_id = v_uid
   for update of ut;
  if not found then
    raise exception 'task_not_found';
  end if;
  if v_t.task_type <> 'quiz' then
    raise exception 'not_a_quiz_task';
  end if;
  if v_t.completed_at is not null then
    raise exception 'already_completed';
  end if;
  if v_t.task_date > private.jst_today() then
    raise exception 'task_not_found';
  end if;

  -- 続き：この課題でやりかけのクイズがあれば、そこから
  select * into v_session
    from public.drill_sessions s
   where s.student_id = v_uid and s.user_task_id = p_user_task_id and s.mode = 'quiz' and not s.finished;

  if not found then
    -- ほかのやりかけ（ドリル・別のクイズ）は、そこで終わりにする（記録は作らない）
    update public.drill_sessions
       set finished = true, ended_at = now()
     where student_id = v_uid and not finished;

    select array_agg(tq.question_id order by tq.position) into v_ids
      from public.task_questions tq
      join public.questions q on q.id = tq.question_id
     where tq.task_id = v_t.task_id;

    if v_ids is null and v_t.quiz_total is not null then
      v_grade_max := (select greatest(1, least(3, u.grade - 6))::smallint from public.users u where u.id = v_uid);
      v_cats := coalesce(v_t.quiz_categories, case when v_t.quiz_category is not null then array[v_t.quiz_category] end);
      select array_agg(p.question_id) into v_ids
        from (
          select p.question_id
            from private.quiz_pool_in(v_t.club_id, v_t.subject, v_cats, v_grade_max) p
           order by case when v_t.quiz_order = 'missed_first' and private.last_missed(v_uid, p.question_id) then 0 else 1 end,
                    random()
           limit v_t.quiz_total
        ) p;
    end if;
    if v_ids is null or cardinality(v_ids) = 0 then
      raise exception 'no_questions';
    end if;

    insert into public.drill_sessions (club_id, student_id, subject, mode, category, grade_max, total, user_task_id, question_ids)
    values (v_club_id, v_uid, v_t.subject, 'quiz', null, 3, cardinality(v_ids), p_user_task_id, v_ids)
    returning * into v_session;
  end if;

  v_prev := private.quiz_previous_correct(v_session);

  return jsonb_build_object(
    'session_id', v_session.id,
    'subject', v_session.subject,
    'mode', 'quiz',
    'category', v_t.title,
    'total', v_session.total,
    'answered', v_session.answered,
    'correct', v_session.correct,
    'pass_rate', v_t.quiz_pass_rate,
    'previous_correct', v_prev,
    'question', private.drill_question_json(v_session)
  );
end;
$$;

------------------------------------------------------------------------------
-- 4. 合格ライン・前回の正解数
------------------------------------------------------------------------------

-- 同じ課題で、この回より前に解き終えた回の正解数（なければ null）
create function private.quiz_previous_correct(p_session public.drill_sessions)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select s.correct
    from public.drill_sessions s
   where p_session.mode = 'quiz' and s.user_task_id = p_session.user_task_id and s.student_id = p_session.student_id
     and s.mode = 'quiz' and s.finished and s.answered >= s.total and s.id <> p_session.id
     and s.started_at <= p_session.started_at
   order by s.started_at desc
   limit 1
$$;
revoke all on function private.quiz_previous_correct(public.drill_sessions) from public, anon, authenticated;

-- 解き終えたとき。クイズは合格ライン（なければ全問）に届いたら課題の完了。
-- 届かなかったときは課題を完了にせず、ドリルと同じく教科の記録にする（できなかった日を作らない）
create or replace function private.finish_drill(p_session_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.drill_sessions;
  v_date date := private.jst_date(p_at);
  v_label text;
  v_note text;
  v_existing public.study_records;
  v_record_id uuid;
  v_task jsonb;
  v_outcome jsonb := '{}'::jsonb;
  v_coins integer := 0;
  v_pass smallint;
  v_quiz jsonb := '{}'::jsonb;
begin
  select * into v_s from public.drill_sessions s where s.id = p_session_id for update;
  if not found or v_s.finished then
    raise exception 'session_not_found';
  end if;

  update public.drill_sessions set finished = true, ended_at = p_at where id = p_session_id;

  -- 途中でやめたときは記録にしない（解いた分は drill_answers に残る）
  if v_s.answered < v_s.total then
    return jsonb_build_object('recorded', false, 'reason', 'not_finished');
  end if;

  if v_s.mode = 'quiz' then
    select t.quiz_pass_rate into v_pass
      from public.user_tasks ut join public.tasks t on t.id = ut.task_id
     where ut.id = v_s.user_task_id;
    v_quiz := jsonb_build_object(
      'pass_rate', v_pass,
      'passed', v_pass is null or v_s.correct * 100 >= v_pass * v_s.total,
      'previous_correct', private.quiz_previous_correct(v_s)
    );
    if v_pass is null or v_s.correct * 100 >= v_pass * v_s.total then
      begin
        v_task := private.complete_task_at(v_s.user_task_id, v_s.student_id, p_at);
      exception when others then
        v_task := null;
      end;
      if v_task is null then
        return v_quiz || jsonb_build_object('recorded', false, 'reason', 'task_not_completed');
      end if;
      return v_quiz || jsonb_build_object('recorded', true, 'via', 'task') || v_task;
    end if;
    -- 合格ラインに届かなかった：下の教科の記録へ
  elsif v_s.user_task_id is not null then
    -- 配信タスクのドリルは、タスクの完了が記録になる（正解数は問わない）
    begin
      v_task := private.complete_task_at(v_s.user_task_id, v_s.student_id, p_at);
    exception when others then
      v_task := null;
    end;
    if v_task is not null then
      return jsonb_build_object('recorded', true, 'via', 'task') || v_task;
    end if;
  end if;

  v_label := case v_s.mode when 'unit' then v_s.category when 'wrong' then 'まちがえた問題' when 'quiz' then 'クイズ' else 'おまかせ' end;
  v_note := 'ドリル ' || v_label || ' ' || v_s.correct || '/' || v_s.total;

  perform pg_advisory_xact_lock(hashtext(v_s.student_id::text || ':' || v_s.subject || ':' || v_date::text));

  select * into v_existing
    from public.study_records r
   where r.student_id = v_s.student_id and r.kind = 'tag' and r.subject = v_s.subject and r.record_date = v_date
   order by r.started_at
   limit 1;

  if found then
    -- 同じ教科を記録ずみ：新しい記録は作らず、内容に書き足す（60文字に収まるときだけ）
    v_record_id := v_existing.id;
    update public.study_records
       set content = case
             when coalesce(btrim(v_existing.content), '') = '' then left(v_note, 60)
             when char_length(v_existing.content || ' ' || v_note) <= 60 then v_existing.content || ' ' || v_note
             else v_existing.content
           end
     where id = v_existing.id;
  else
    insert into public.study_records (club_id, student_id, kind, subject, content, started_at, ended_at, record_date)
    values (v_s.club_id, v_s.student_id, 'tag', v_s.subject, left(v_note, 60), v_s.started_at, p_at, v_date)
    returning id into v_record_id;

    perform private.record_study_activity(v_s.student_id, v_s.club_id, v_date);
    v_coins := private.award_study_day(v_s.student_id, v_s.club_id, v_date);
  end if;

  update public.drill_sessions set study_record_id = v_record_id where id = p_session_id;
  v_outcome := private.record_outcome(v_s.student_id, v_date);

  return v_outcome || v_quiz || jsonb_build_object(
    'recorded', true, 'via', 'tag', 'record_id', v_record_id, 'recorded_at', p_at,
    'already_recorded', v_existing.id is not null, 'coins_granted', v_coins
  );
end;
$$;

-- 結果の画面：合格ラインと前回の正解数も返す
do $$
declare
  d text := pg_get_functiondef('public.drill_result(uuid)'::regprocedure);
  k text := E'''finished'', v_s.finished,\n';
begin
  if position(k in d) = 0 then
    raise exception 'drill_result の形が想定と違います';
  end if;
  execute replace(d, k, k
    || E'    ''pass_rate'', (select t.quiz_pass_rate from public.user_tasks ut join public.tasks t on t.id = ut.task_id where v_s.mode = ''quiz'' and ut.id = v_s.user_task_id),\n'
    || E'    ''previous_correct'', private.quiz_previous_correct(v_s),\n');
end $$;

------------------------------------------------------------------------------
-- 5. 課題を出す：範囲・単元の複数・出し方・合格ライン
------------------------------------------------------------------------------
drop function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint);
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
  p_quiz_pass_rate smallint default null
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
  v_type text := coalesce(p_task_type, 'report');
  v_qids text[];
  v_cats text[];
  v_range public.quiz_ranges;
  v_total smallint;
  v_order text;
  v_has_quiz_args boolean := p_question_ids is not null or nullif(btrim(coalesce(p_quiz_category, '')), '') is not null
    or p_quiz_total is not null or p_quiz_categories is not null or p_quiz_range_id is not null
    or p_quiz_order is not null or p_quiz_pass_rate is not null;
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

  if v_type not in ('report', 'quiz') then
    raise exception 'invalid_task_type' using errcode = '22023';
  end if;
  if v_type = 'report' and v_has_quiz_args then
    raise exception 'invalid_quiz' using errcode = '22023';
  end if;
  if p_quiz_pass_rate is not null and p_quiz_pass_rate not in (60, 80) then
    raise exception 'invalid_quiz' using errcode = '22023';
  end if;

  if v_type = 'quiz' then
    if p_question_ids is not null then
      -- 問題を選ぶ：1〜30問、同じ問題は1回、その教科で、共通の問題バンクかこの教室の問題。並びは選んだ順
      if p_quiz_category is not null or p_quiz_total is not null or p_quiz_categories is not null
         or p_quiz_range_id is not null or p_quiz_order is not null then
        raise exception 'invalid_quiz' using errcode = '22023';
      end if;
      select array_agg(x.id order by x.n) into v_qids
        from (
          select s.id, min(s.n) as n
            from unnest(p_question_ids) with ordinality as s(id, n)
           group by s.id
        ) x;
      if v_qids is null or cardinality(v_qids) not between 1 and 30 then
        raise exception 'invalid_quiz' using errcode = '22023';
      end if;
      if exists (
        select 1 from unnest(v_qids) as s(id)
         where not exists (
           select 1 from public.questions q
            where q.id = s.id and q.active and q.subject = p_subject
              and (q.owner_club_id is null or q.owner_club_id = p_club_id)
         )
      ) then
        raise exception 'invalid_quiz' using errcode = '22023';
      end if;
    else
      -- おまかせ：範囲（または単元。なくてよい）と問題数。出せる問題が1問もなければ出さない
      if p_quiz_range_id is not null then
        select * into v_range from public.quiz_ranges r
         where r.id = p_quiz_range_id and r.club_id = p_club_id and r.archived_at is null;
        if not found or v_range.subject <> p_subject then
          raise exception 'invalid_quiz' using errcode = '22023';
        end if;
        v_cats := v_range.categories;
      else
        v_cats := private.clean_categories(coalesce(p_quiz_categories, array[p_quiz_category]));
      end if;
      if v_cats is not null and cardinality(v_cats) > 30 then
        raise exception 'invalid_quiz' using errcode = '22023';
      end if;
      v_total := p_quiz_total;
      if v_total is null or v_total not between 1 and 30 then
        raise exception 'invalid_quiz' using errcode = '22023';
      end if;
      v_order := coalesce(p_quiz_order, 'missed_first');
      if v_order not in ('random', 'missed_first') then
        raise exception 'invalid_quiz' using errcode = '22023';
      end if;
      if not exists (select 1 from private.quiz_pool_in(p_club_id, p_subject, v_cats, null)) then
        raise exception 'no_questions' using errcode = '22023';
      end if;
    end if;
  end if;

  insert into public.tasks (
    club_id, kind, title, subject, note, task_type, starts_on, due_on, recurrence,
    estimated_minutes, reward_coins, target_grades, created_by, created_by_role,
    quiz_category, quiz_total, quiz_categories, quiz_range_id, quiz_order, quiz_pass_rate
  ) values (
    p_club_id, 'assigned', btrim(p_title), p_subject, v_note, v_type,
    coalesce(p_starts_on, private.jst_today()), p_due_on, coalesce(p_recurrence, 'none'),
    p_estimated_minutes, 10, p_target_grades, v_uid,
    case when v_operator then 'operator' else 'teacher' end,
    -- 単元が1つのときは、前の段階の列にも入れる（表示を変えないため）
    case when v_type = 'quiz' and v_qids is null and cardinality(v_cats) = 1 then v_cats[1] end,
    case when v_type = 'quiz' and v_qids is null then v_total end,
    case when v_type = 'quiz' and v_qids is null then v_cats end,
    case when v_type = 'quiz' and v_qids is null then v_range.id end,
    case when v_type = 'quiz' and v_qids is null then v_order end,
    case when v_type = 'quiz' then p_quiz_pass_rate end
  )
  returning id into v_id;

  if v_students is not null then
    insert into public.task_recipients (task_id, student_id, club_id)
    select v_id, s, p_club_id from unnest(v_students) as s;
  end if;
  if v_qids is not null then
    insert into public.task_questions (task_id, question_id, position, club_id)
    select v_id, s.id, s.n::smallint, p_club_id from unnest(v_qids) with ordinality as s(id, n);
  end if;
  return v_id;
end;
$$;
revoke all on function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint, text[], uuid, text, smallint) from public, anon, authenticated;
grant execute on function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint, text[], uuid, text, smallint) to authenticated;

------------------------------------------------------------------------------
-- 6. 復習クイズ：生徒がまちがえた問題だけで、その生徒にだけ出す
------------------------------------------------------------------------------
create function public.create_review_quiz(p_task_id uuid, p_student_id uuid, p_due_on date default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tasks;
  v_missed text[];
  v_today date := private.jst_today();
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_t from public.tasks t where t.id = p_task_id and t.kind = 'assigned';
  if not found or v_t.task_type <> 'quiz' then
    raise exception 'task_not_found';
  end if;
  if not (private.is_operator() or private.is_teacher_of(v_t.club_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- その生徒が、この課題で最後に解き終えた回のまちがえた問題（出した順）。止めた問題は除く
  select array_agg(da.question_id order by array_position(s.question_ids, da.question_id)) into v_missed
    from (
      select ds.*
        from public.drill_sessions ds
        join public.user_tasks ut on ut.id = ds.user_task_id
       where ut.task_id = p_task_id and ds.student_id = p_student_id
         and ds.mode = 'quiz' and ds.finished and ds.answered >= ds.total
       order by ds.ended_at desc
       limit 1
    ) s
    join public.drill_answers da on da.session_id = s.id and not da.correct
    join public.questions q on q.id = da.question_id and q.active;
  if v_missed is null then
    raise exception 'no_missed' using errcode = '22023';
  end if;

  return public.create_assignment(
    v_t.club_id,
    left(v_t.title, 56) || ' 復習',
    v_t.subject,
    null,
    v_today,
    coalesce(p_due_on, v_today + 7),
    'none',
    null,
    null,
    array[p_student_id],
    'quiz',
    v_missed
  );
end;
$$;
revoke all on function public.create_review_quiz(uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.create_review_quiz(uuid, uuid, date) to authenticated;

------------------------------------------------------------------------------
-- 7. 進捗の表：単元（複数）・出し方・合格ライン
------------------------------------------------------------------------------
do $$
declare
  d text := pg_get_functiondef('public.assignment_board(uuid)'::regprocedure);
  k text := E'''quiz_category'', t.quiz_category, ''quiz_auto'', t.quiz_total is not null,\n';
begin
  if position(k in d) = 0 then
    raise exception 'assignment_board の形が想定と違います';
  end if;
  execute replace(d, k, k
    || E'        ''quiz_categories'', t.quiz_categories, ''quiz_order'', t.quiz_order, ''quiz_pass_rate'', t.quiz_pass_rate,\n');
end $$;
