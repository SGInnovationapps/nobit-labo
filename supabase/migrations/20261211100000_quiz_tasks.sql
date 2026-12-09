-- 仕様書 v1.9 11章 D：4択クイズの課題
--
--   1. 教室の問題：questions に owner_club_id（null＝共通の問題バンク）を足す。講師が自教室の問題を作る（画面19）。
--      教室の問題は、その教室のクイズの課題にだけ出る（ドリル・ほかの組織には出ない）
--   2. クイズの課題：tasks.task_type = 'quiz'。問題は「選ぶ」（task_questions、1〜30問、並びつき）か
--      「おまかせ」（tasks.quiz_category・quiz_total。生徒が始めるときに問題バンクと教室の問題から選ぶ）
--   3. 解く：ドリルの仕組み（drill_sessions・drill_answers・answer_drill）をそのまま使う。mode = 'quiz'。
--      出す問題は始めるときに drill_sessions.question_ids に決める。採点はサーバー側（正解は画面に渡さない）
--   4. 完了：全問に答えたら、正解数を問わずその課題の完了（complete_task_at。講師の課題の10コイン・1日30コインまで）。
--      「完了」ボタンとタイマーからは完了させない。途中で閉じても、続きから解ける
--   5. 見える範囲：講師（と運営）は、自教室のクイズの課題の正解数と、まちがえた問題を見られる（保護者同意 v4）。
--      教室の管理者・体操クラブの管理者には見せない（関数が forbidden を返す。テーブルの RLS は足さない）
--
-- ここでは作らないもの：単元ごとの正解率の推移（06 ふりかえり）、問題の画像の取り込み、教材ファイル（E）

------------------------------------------------------------------------------
-- 1. 教室の問題
------------------------------------------------------------------------------
alter table public.questions
  add column owner_club_id uuid references public.clubs (id) on delete cascade,
  add column created_by uuid references public.users (id) on delete set null;
comment on column public.questions.owner_club_id is 'null = 共通の問題バンク（ラボドリ由来）。値があれば、その教室の講師が作った問題（その教室のクイズの課題にだけ出る）';

-- 教室の問題は5教科のどれでもよく、学年はなくてよい（高校生もいるため）。共通の問題バンクは今までどおり
alter table public.questions drop constraint questions_subject_check;
alter table public.questions add constraint questions_subject_check
  check (subject in ('英語', '数学', '国語', '理科', '社会'));
alter table public.questions add constraint questions_bank_subject
  check (owner_club_id is not null or subject in ('英語', '理科', '社会'));
alter table public.questions alter column grade drop not null;
alter table public.questions add constraint questions_bank_grade
  check (owner_club_id is not null or grade is not null);

create index questions_owner_idx on public.questions (owner_club_id, subject, category) where owner_club_id is not null;

-- ドリル（共通の問題バンク）には、教室の問題を出さない
do $$
declare
  f text;
  d text;
  k text;
  n integer;
begin
  foreach f in array array[
    'private.drill_pool(uuid, text, smallint, text, text)',
    'private.drill_wrong_ids(uuid, text, smallint)',
    'public.my_drill_units(text, smallint)',
    'public.drill_categories(text, smallint)',
    'public.question_bank_summary()'
  ] loop
    d := pg_get_functiondef(f::regprocedure);
    k := 'q.active';
    n := (char_length(d) - char_length(replace(d, k, ''))) / char_length(k);
    if n <> 1 then
      raise exception '% の形が想定と違います（q.active が % か所）', f, n;
    end if;
    execute replace(d, k, 'q.active and q.owner_club_id is null');
  end loop;
end $$;

------------------------------------------------------------------------------
-- 2. クイズの課題
------------------------------------------------------------------------------
alter table public.tasks
  add column quiz_category text check (quiz_category is null or char_length(btrim(quiz_category)) between 1 and 60),
  add column quiz_total smallint check (quiz_total is null or quiz_total between 1 and 30);
comment on column public.tasks.quiz_category is 'おまかせのクイズの単元。null なら教科のすべての単元から';
comment on column public.tasks.quiz_total is 'おまかせのクイズの問題数（1〜30）。問題を選んだクイズは null（task_questions の数）';
alter table public.tasks add constraint tasks_quiz_fields check (
  task_type = 'quiz' or (quiz_category is null and quiz_total is null)
);
alter table public.tasks add constraint tasks_quiz_shape check (
  task_type <> 'quiz' or (kind = 'assigned' and drill_subject is null)
);

-- 選んだ問題（並びつき）
create table public.task_questions (
  task_id uuid not null references public.tasks (id) on delete cascade,
  question_id text not null references public.questions (id) on delete restrict,
  position smallint not null check (position between 1 and 30),
  club_id uuid not null references public.clubs (id) on delete restrict,
  primary key (task_id, question_id),
  unique (task_id, position)
);
comment on table public.task_questions is '問題を選んで出したクイズの課題の問題と並び。書き込みは create_assignment() だけ。';
create index task_questions_club_idx on public.task_questions (club_id);
alter table public.task_questions enable row level security;
create policy task_questions_select on public.task_questions for select to authenticated
  using ((select private.is_operator()) or club_id in (select private.teacher_club_ids()));
revoke all on public.task_questions from anon, authenticated;
grant select on public.task_questions to authenticated;

------------------------------------------------------------------------------
-- 3. 解く（ドリルの仕組みを使う）
------------------------------------------------------------------------------
alter table public.drill_sessions drop constraint drill_sessions_mode_check;
alter table public.drill_sessions add constraint drill_sessions_mode_check
  check (mode in ('mixed', 'unit', 'wrong', 'quiz'));
alter table public.drill_sessions drop constraint drill_sessions_subject_check;
alter table public.drill_sessions add constraint drill_sessions_subject_check
  check (subject in ('英語', '数学', '国語', '理科', '社会'));
alter table public.drill_sessions add column question_ids text[];
comment on column public.drill_sessions.question_ids is 'クイズ（mode = quiz）で出す問題と並び。始めるときに決める';
alter table public.drill_sessions add constraint drill_sessions_quiz_shape check (
  (mode = 'quiz') = (question_ids is not null)
  and (mode <> 'quiz' or (user_task_id is not null and cardinality(question_ids) = total))
);
create index drill_sessions_user_task_idx on public.drill_sessions (user_task_id) where user_task_id is not null;

-- クイズの課題で出せる問題：共通の問題バンクと、その教室の問題
create function private.quiz_pool(p_club_id uuid, p_subject text, p_category text, p_grade_max smallint)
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
     and (p_category is null or q.category = p_category)
     -- 単元を決めていないときは、共通の問題バンクは生徒の学年までにする
     and (p_category is not null or q.owner_club_id is not null or p_grade_max is null or q.grade <= p_grade_max)
$$;
revoke all on function private.quiz_pool(uuid, text, text, smallint) from public, anon, authenticated;

-- 1問を取り出す。クイズは決めた並びの順に、ドリルは今までどおり
create or replace function private.drill_question_json(p_session public.drill_sessions)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.questions;
begin
  if p_session.mode = 'quiz' then
    select q.* into v_q
      from unnest(p_session.question_ids) with ordinality as s(id, n)
      join public.questions q on q.id = s.id
     where not exists (
       select 1 from public.drill_answers da where da.session_id = p_session.id and da.question_id = q.id
     )
     order by s.n
     limit 1;
  else
    select q.* into v_q
      from private.drill_pool(p_session.student_id, p_session.subject, p_session.grade_max, p_session.mode, p_session.category) p
      join public.questions q on q.id = p.question_id
     where not exists (
       select 1 from public.drill_answers da where da.session_id = p_session.id and da.question_id = q.id
     )
     order by random()
     limit 1;
  end if;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'id', v_q.id,
    'subject', v_q.subject,
    'grade', v_q.grade,
    'category', v_q.category,
    'body', v_q.body,
    'image_url', v_q.image_url,
    'choices', (select jsonb_agg(c order by random()) from unnest(array[v_q.answer] || v_q.distractors) as c)
  );
end;
$$;

-- 始める（続きがあれば続きから）
create function public.start_quiz(p_user_task_id uuid)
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
  v_session public.drill_sessions;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  v_club_id := private.my_usable_club_id();
  if v_club_id is null then
    raise exception 'not_approved_student';
  end if;

  select ut.id, ut.club_id, ut.completed_at, ut.task_date, t.id as task_id, t.title, t.subject, t.task_type,
         t.quiz_category, t.quiz_total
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
      select array_agg(p.question_id) into v_ids
        from (
          select p.question_id
            from private.quiz_pool(v_t.club_id, v_t.subject, v_t.quiz_category, v_grade_max) p
           order by random()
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

  return jsonb_build_object(
    'session_id', v_session.id,
    'subject', v_session.subject,
    'mode', 'quiz',
    'category', v_t.title,
    'total', v_session.total,
    'answered', v_session.answered,
    'correct', v_session.correct,
    'question', private.drill_question_json(v_session)
  );
end;
$$;
revoke all on function public.start_quiz(uuid) from public, anon, authenticated;
grant execute on function public.start_quiz(uuid) to authenticated;

-- 答える：クイズは、決めた問題の中だけを受け付ける（教室の問題・あとで止めた問題も、出したものは採点する）
create or replace function private.answer_drill_at(p_session_id uuid, p_question_id text, p_choice text, p_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.drill_sessions;
  v_q public.questions;
  v_correct boolean;
  v_rows integer;
  v_result jsonb := '{}'::jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_s from public.drill_sessions s where s.id = p_session_id and s.student_id = v_uid for update;
  if not found then
    raise exception 'session_not_found';
  end if;
  if v_s.finished then
    raise exception 'session_finished';
  end if;
  if v_s.answered >= v_s.total then
    raise exception 'session_finished';
  end if;

  if v_s.mode = 'quiz' then
    if not (p_question_id = any (v_s.question_ids)) then
      raise exception 'question_out_of_range';
    end if;
    select * into v_q from public.questions q where q.id = p_question_id;
    if not found then
      raise exception 'question_not_found';
    end if;
  else
    select * into v_q from public.questions q where q.id = p_question_id and q.active and q.owner_club_id is null;
    if not found then
      raise exception 'question_not_found';
    end if;
    if v_q.subject <> v_s.subject or v_q.grade > v_s.grade_max then
      raise exception 'question_out_of_range';
    end if;
  end if;

  v_correct := (p_choice is not null and p_choice = v_q.answer);

  -- 同じ問題への二度目の回答は受け付けない（点数を稼げないように）
  insert into public.drill_answers (session_id, club_id, student_id, question_id, correct, answered_at)
  values (p_session_id, v_s.club_id, v_uid, p_question_id, v_correct, p_at)
  on conflict (session_id, question_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'already_answered';
  end if;

  update public.drill_sessions
     set answered = answered + 1, correct = correct + (case when v_correct then 1 else 0 end)
   where id = p_session_id
  returning * into v_s;

  if v_s.answered >= v_s.total then
    v_result := private.finish_drill(p_session_id, p_at);
  end if;

  return jsonb_build_object(
    'correct', v_correct,
    'answer', v_q.answer,
    'explanation', v_q.explanation,
    'answered', v_s.answered,
    'total', v_s.total,
    'correct_count', v_s.correct,
    'finished', v_s.answered >= v_s.total,
    'result', case when v_s.answered >= v_s.total then v_result else null end
  );
end;
$$;

-- 解き終えたとき：クイズは課題の完了だけ（教科の記録は作らない）
do $$
declare
  d text := pg_get_functiondef('private.finish_drill(uuid, timestamptz)'::regprocedure);
  k text := E'  -- 配信タスクのドリルは、タスクの完了が記録になる（正解数は問わない）\n';
begin
  if position(k in d) = 0 then
    raise exception 'finish_drill の形が想定と違います';
  end if;
  d := replace(d, k,
       E'  -- クイズの課題は、全問に答えたら課題の完了（正解数は問わない）。完了できなかったら記録にしない\n'
    || E'  if v_s.mode = ''quiz'' then\n'
    || E'    begin\n'
    || E'      v_task := private.complete_task_at(v_s.user_task_id, v_s.student_id, p_at);\n'
    || E'    exception when others then\n'
    || E'      v_task := null;\n'
    || E'    end;\n'
    || E'    if v_task is null then\n'
    || E'      return jsonb_build_object(''recorded'', false, ''reason'', ''task_not_completed'');\n'
    || E'    end if;\n'
    || E'    return jsonb_build_object(''recorded'', true, ''via'', ''task'') || v_task;\n'
    || E'  end if;\n\n'
    || k);
  execute d;
end $$;

-- 結果：クイズは、まちがえた問題を出題の順に
do $$
declare
  d text := pg_get_functiondef('public.drill_result(uuid)'::regprocedure);
  k text := 'order by da.answered_at)';
begin
  if position(k in d) = 0 then
    raise exception 'drill_result の形が想定と違います';
  end if;
  execute replace(d, k, 'order by array_position(v_s.question_ids, da.question_id), da.answered_at)');
end $$;

------------------------------------------------------------------------------
-- 4. 「完了」ボタンとタイマーからは、クイズの課題を完了させない
------------------------------------------------------------------------------
create or replace function public.complete_task(p_user_task_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_task record;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select t.drill_subject, t.task_type into v_task
    from public.user_tasks ut
    join public.tasks t on t.id = ut.task_id
   where ut.id = p_user_task_id and ut.student_id = v_uid;
  -- ドリルのタスクは、問題を解き終えたときだけ完了になる（private.finish_drill が行う）
  if v_task.drill_subject is not null then
    raise exception 'drill_task_needs_drill';
  end if;
  -- クイズの課題は、全問に答えたときだけ完了になる
  if v_task.task_type = 'quiz' then
    raise exception 'quiz_task_needs_quiz';
  end if;
  return private.complete_task_at(p_user_task_id, v_uid, now());
end;
$$;

do $$
declare
  d text := pg_get_functiondef('public.start_study_timer(text, text, uuid)'::regprocedure);
  k text := E'    raise exception ''task_not_found'';\n  end if;\n';
begin
  if position(k in d) = 0 then
    raise exception 'start_study_timer の形が想定と違います';
  end if;
  d := replace(d, k, k
    || E'  if p_user_task_id is not null and exists (\n'
    || E'    select 1 from public.user_tasks ut join public.tasks t on t.id = ut.task_id\n'
    || E'     where ut.id = p_user_task_id and (t.task_type = ''quiz'' or t.drill_subject is not null)\n'
    || E'  ) then\n'
    || E'    raise exception ''quiz_task_needs_quiz'';\n'
    || E'  end if;\n');
  execute d;
end $$;

------------------------------------------------------------------------------
-- 5. 課題を出す：種類（完了報告・4択クイズ）と、クイズの問題
------------------------------------------------------------------------------
drop function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[]);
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
  p_quiz_total smallint default null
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
  v_category text := nullif(btrim(coalesce(p_quiz_category, '')), '');
  v_total smallint;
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
  if v_type = 'report' and (p_question_ids is not null or v_category is not null or p_quiz_total is not null) then
    raise exception 'invalid_quiz' using errcode = '22023';
  end if;
  if v_type = 'quiz' then
    if p_question_ids is not null then
      -- 問題を選ぶ：1〜30問、同じ問題は1回、その教科で、共通の問題バンクかこの教室の問題
      if v_category is not null or p_quiz_total is not null then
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
      -- おまかせ：単元（なくてよい）と問題数。出せる問題が1問もなければ出さない
      v_total := p_quiz_total;
      if v_total is null or v_total not between 1 and 30 then
        raise exception 'invalid_quiz' using errcode = '22023';
      end if;
      if not exists (select 1 from private.quiz_pool(p_club_id, p_subject, v_category, null)) then
        raise exception 'no_questions' using errcode = '22023';
      end if;
    end if;
  end if;

  insert into public.tasks (
    club_id, kind, title, subject, note, task_type, starts_on, due_on, recurrence,
    estimated_minutes, reward_coins, target_grades, created_by, created_by_role, quiz_category, quiz_total
  ) values (
    p_club_id, 'assigned', btrim(p_title), p_subject, v_note, v_type,
    coalesce(p_starts_on, private.jst_today()), p_due_on, coalesce(p_recurrence, 'none'),
    p_estimated_minutes, 10, p_target_grades, v_uid,
    case when v_operator then 'operator' else 'teacher' end,
    case when v_type = 'quiz' and v_qids is null then v_category end,
    case when v_type = 'quiz' and v_qids is null then v_total end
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
revoke all on function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint) from public, anon, authenticated;
grant execute on function public.create_assignment(uuid, text, text, text, date, date, text, integer, smallint[], uuid[], text, text[], text, smallint) to authenticated;

------------------------------------------------------------------------------
-- 6. 進捗の表：クイズのマスに正解数（8/10）
------------------------------------------------------------------------------
do $$
declare
  d text := pg_get_functiondef('public.assignment_board(uuid)'::regprocedure);
  k1 text := E'''archived_at'', t.archived_at, ''created_at'', t.created_at\n';
  k2 text := E'''completed_at'', c.completed_at, ''seen_at'', c.seen_at\n';
begin
  if position(k1 in d) = 0 or position(k2 in d) = 0 then
    raise exception 'assignment_board の形が想定と違います';
  end if;
  d := replace(d, k1, E'''archived_at'', t.archived_at, ''created_at'', t.created_at,\n'
    || E'        ''quiz_category'', t.quiz_category, ''quiz_auto'', t.quiz_total is not null,\n'
    || E'        ''quiz_count'', case when t.task_type = ''quiz'' then coalesce(t.quiz_total, (select count(*)::int from public.task_questions tq where tq.task_id = t.id)) end\n');
  d := replace(d, k2, E'''completed_at'', c.completed_at, ''seen_at'', c.seen_at,\n'
    || E'        ''quiz_correct'', (select s.correct from public.drill_sessions s where s.user_task_id = c.id and s.mode = ''quiz'' and s.finished and s.answered >= s.total order by s.ended_at desc limit 1),\n'
    || E'        ''quiz_total'', (select s.total from public.drill_sessions s where s.user_task_id = c.id and s.mode = ''quiz'' and s.finished and s.answered >= s.total order by s.ended_at desc limit 1)\n');
  execute d;
end $$;

-- クイズの課題の結果（講師・運営）：問題ごとの正解数と、生徒ごとのまちがえた問題。
-- くり返さない課題はすべての日、くり返す課題はその日（既定は今日）の分
create function public.quiz_task_result(p_task_id uuid, p_date date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_t public.tasks;
  v_date date := coalesce(p_date, private.jst_today());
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

  return (
    with s as (
      -- 生徒ごとに、解き終えた最後の1回
      select distinct on (ds.student_id) ds.*
        from public.drill_sessions ds
        join public.user_tasks ut on ut.id = ds.user_task_id
       where ut.task_id = p_task_id and ds.mode = 'quiz' and ds.finished and ds.answered >= ds.total
         and (v_t.recurrence = 'none' or ut.task_date = v_date)
         and private.is_approved_student(ut.club_id, ut.student_id)
       order by ds.student_id, ds.ended_at desc
    ),
    a as (
      select da.*, s.question_ids from public.drill_answers da join s on s.id = da.session_id
    )
    select jsonb_build_object(
      'task_id', v_t.id,
      'title', v_t.title,
      'subject', v_t.subject,
      'date', case when v_t.recurrence = 'none' then null else v_date end,
      'finished', (select count(*)::int from s),
      'questions', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', q.id, 'position', x.position, 'body', q.body, 'answer', q.answer, 'category', q.category,
                 'source', case when q.owner_club_id is null then 'bank' else 'club' end,
                 'answered', x.answered, 'correct', x.correct
               ) order by x.position nulls last, x.answered desc, q.id)
          from (
            select coalesce(tq.question_id, a2.question_id) as question_id,
                   tq.position,
                   coalesce(a2.answered, 0) as answered,
                   coalesce(a2.correct, 0) as correct
              from (select * from public.task_questions where task_id = p_task_id) tq
              full join (
                select a.question_id, count(*)::int as answered, count(*) filter (where a.correct)::int as correct
                  from a group by a.question_id
              ) a2 on a2.question_id = tq.question_id
          ) x
          join public.questions q on q.id = x.question_id
      ), '[]'::jsonb),
      'students', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', s.student_id,
                 'name', (select u.display_name from public.users u where u.id = s.student_id),
                 'correct', s.correct, 'total', s.total, 'finished_at', s.ended_at,
                 'missed', (select coalesce(jsonb_agg(a.question_id order by array_position(a.question_ids, a.question_id)), '[]'::jsonb)
                              from a where a.session_id = s.id and not a.correct)
               ) order by s.correct, s.ended_at)
          from s
      ), '[]'::jsonb)
    )
  );
end;
$$;
revoke all on function public.quiz_task_result(uuid, date) from public, anon, authenticated;
grant execute on function public.quiz_task_result(uuid, date) to authenticated;

------------------------------------------------------------------------------
-- 7. 問題（画面19）：講師が探す・作る・直す・使わない
------------------------------------------------------------------------------

-- 単元の一覧（教科ごと）。共通の問題バンクと、この教室の問題
create function public.quiz_categories(p_club_id uuid, p_subject text)
returns table (category text, bank integer, club integer)
language plpgsql
stable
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
  return query
    select q.category,
           count(*) filter (where q.owner_club_id is null)::int,
           count(*) filter (where q.owner_club_id is not null)::int
      from public.questions q
     where q.active and q.subject = p_subject and (q.owner_club_id is null or q.owner_club_id = p_club_id)
     group by q.category
     order by q.category;
end;
$$;

-- 問題を探す。p_source：all／bank（共通）／club（この教室）。講師は答えも見る（問題を選ぶため）
create function public.quiz_questions(
  p_club_id uuid,
  p_subject text,
  p_category text default null,
  p_source text default 'all',
  p_search text default null,
  p_limit integer default 200
)
returns table (
  id text, subject text, grade smallint, category text, body text, answer text, distractors text[],
  explanation text, source text, used boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  if not (private.is_operator() or private.is_teacher_of(p_club_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select q.id, q.subject, q.grade, q.category, q.body, q.answer, q.distractors, q.explanation,
           case when q.owner_club_id is null then 'bank' else 'club' end,
           exists (select 1 from public.drill_answers da where da.question_id = q.id)
      from public.questions q
     where q.active and q.subject = p_subject
       and (q.owner_club_id is null or q.owner_club_id = p_club_id)
       and (coalesce(p_source, 'all') = 'all'
            or (p_source = 'bank' and q.owner_club_id is null)
            or (p_source = 'club' and q.owner_club_id = p_club_id))
       and (nullif(btrim(coalesce(p_category, '')), '') is null or q.category = btrim(p_category))
       and (v_search is null or strpos(q.body, v_search) > 0 or strpos(q.answer, v_search) > 0)
     order by (q.owner_club_id is null), q.category, q.grade nulls first, q.id
     limit least(greatest(coalesce(p_limit, 200), 1), 500);
end;
$$;

-- この教室の問題の数（画面19 の「教室の問題 24」）
create function public.club_question_count(p_club_id uuid)
returns integer
language plpgsql
stable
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
  return (select count(*)::int from public.questions q where q.owner_club_id = p_club_id and q.active);
end;
$$;

-- 教室の問題を作る・直す。p_id が null なら作る。生徒が答えたことのある問題は直さない（結果の意味が変わるため）
create function public.save_club_question(
  p_club_id uuid,
  p_id text,
  p_subject text,
  p_category text,
  p_body text,
  p_answer text,
  p_distractors text[],
  p_explanation text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id text;
  v_choices text[];
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not (private.is_operator() or private.is_teacher_of(p_club_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_distractors is null or cardinality(p_distractors) <> 3 then
    raise exception 'invalid_choices' using errcode = '22023';
  end if;
  v_choices := array[btrim(coalesce(p_answer, ''))] || (select array_agg(btrim(coalesce(x, ''))) from unnest(p_distractors) as x);
  if exists (select 1 from unnest(v_choices) as c where c = '')
     or (select count(distinct c) from unnest(v_choices) as c) <> 4 then
    raise exception 'invalid_choices' using errcode = '22023';
  end if;

  if p_id is null then
    v_id := 'c_' || replace(gen_random_uuid()::text, '-', '');
    insert into public.questions (id, subject, grade, category, difficulty, body, answer, distractors, explanation, owner_club_id, created_by)
    values (v_id, p_subject, null, btrim(p_category), 1, btrim(p_body), v_choices[1], v_choices[2:4],
            nullif(btrim(coalesce(p_explanation, '')), ''), p_club_id, v_uid);
    return v_id;
  end if;

  if not exists (select 1 from public.questions q where q.id = p_id and q.owner_club_id = p_club_id) then
    raise exception 'question_not_found';
  end if;
  if exists (select 1 from public.drill_answers da where da.question_id = p_id) then
    raise exception 'question_in_use' using errcode = '55000';
  end if;
  update public.questions
     set subject = p_subject, category = btrim(p_category), body = btrim(p_body), answer = v_choices[1],
         distractors = v_choices[2:4], explanation = nullif(btrim(coalesce(p_explanation, '')), ''), active = true
   where id = p_id;
  return p_id;
end;
$$;

-- 教室の問題を使わないようにする（出した課題・答えの記録は残る。新しい課題には選べない）
create function public.archive_club_question(p_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  select q.owner_club_id into v_club from public.questions q where q.id = p_id;
  if v_club is null then
    raise exception 'question_not_found';
  end if;
  if not (private.is_operator() or private.is_teacher_of(v_club)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.questions set active = false where id = p_id;
end;
$$;

revoke all on function public.quiz_categories(uuid, text) from public, anon, authenticated;
revoke all on function public.quiz_questions(uuid, text, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.club_question_count(uuid) from public, anon, authenticated;
revoke all on function public.save_club_question(uuid, text, text, text, text, text, text[], text) from public, anon, authenticated;
revoke all on function public.archive_club_question(text) from public, anon, authenticated;
grant execute on function public.quiz_categories(uuid, text) to authenticated;
grant execute on function public.quiz_questions(uuid, text, text, text, text, integer) to authenticated;
grant execute on function public.club_question_count(uuid) to authenticated;
grant execute on function public.save_club_question(uuid, text, text, text, text, text, text[], text) to authenticated;
grant execute on function public.archive_club_question(text) to authenticated;

------------------------------------------------------------------------------
-- 8. 生徒のホーム：クイズの問題数（task_questions は生徒から読めないため）
------------------------------------------------------------------------------
drop function public.my_assignment_info(date);
create function public.my_assignment_info(p_date date default null)
returns table (user_task_id uuid, note text, assigned_by text, seen_by text, seen_at timestamptz, task_type text, quiz_count integer)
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
         case when t.task_type = 'quiz' then coalesce(t.quiz_total, (select count(*)::int from public.task_questions tq where tq.task_id = t.id)) end
    from public.user_tasks ut
    join public.tasks t on t.id = ut.task_id
   where ut.student_id = (select auth.uid())
     and ut.task_date = coalesce(p_date, private.jst_today())
     and not ut.is_free
$$;
revoke all on function public.my_assignment_info(date) from public, anon, authenticated;
grant execute on function public.my_assignment_info(date) to authenticated;
