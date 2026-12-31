-- 単元を決めたドリルの配信タスクが、生徒の学年より上の単元だと no_questions で始められない不具合を直す。
-- 変えるのは start_drill の出題の範囲の決め方だけ（ほかは 20261016170000_drill_tasks.sql と同じ）

create or replace function public.start_drill(
  p_subject text,
  p_mode text default 'mixed',
  p_category text default null,
  p_grade_max smallint default null,
  p_total smallint default 10,
  p_user_task_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_club_id uuid;
  v_subject text := p_subject;
  v_mode text := p_mode;
  v_category text := nullif(btrim(coalesce(p_category, '')), '');
  v_grade_max smallint;
  v_total smallint := coalesce(p_total, 10);
  v_pool integer;
  v_task record;
  v_session public.drill_sessions;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  v_club_id := private.my_usable_club_id();
  if v_club_id is null then
    raise exception 'not_approved_student';
  end if;

  -- タスクから始めたときは、運営が決めた指定で上書きする
  if p_user_task_id is not null then
    select t.drill_subject, t.drill_category, t.drill_total, t.drill_grade_max, ut.completed_at
      into v_task
      from public.user_tasks ut
      join public.tasks t on t.id = ut.task_id
     where ut.id = p_user_task_id and ut.student_id = v_uid;
    if not found then
      raise exception 'task_not_found';
    end if;
    if v_task.drill_subject is null then
      raise exception 'not_a_drill_task';
    end if;
    if v_task.completed_at is not null then
      raise exception 'already_completed';
    end if;
    v_subject := v_task.drill_subject;
    v_category := v_task.drill_category;
    v_mode := case when v_task.drill_category is null then 'mixed' else 'unit' end;
    v_total := v_task.drill_total;
    -- 単元を決めたタスクは、生徒の学年で絞らない（配信画面では学年より上の単元も選べる。
    -- 絞ると0問になり、その生徒はタスクを完了できない）。おまかせはこれまでどおり学年まで
    v_grade_max := coalesce(v_task.drill_grade_max, case when v_task.drill_category is not null then 3 end);
  end if;

  if v_subject is null or v_subject not in ('英語', '理科', '社会') then
    raise exception 'invalid_subject' using errcode = '23514';
  end if;
  if v_mode is null or v_mode not in ('mixed', 'unit', 'wrong') then
    raise exception 'invalid_mode';
  end if;
  if v_mode = 'unit' and v_category is null then
    raise exception 'category_required';
  end if;
  if v_total < 1 or v_total > 50 then
    raise exception 'invalid_total';
  end if;

  -- 学年は、入っていなければ本人の学年から（中1=7, 中2=8, 中3=9）
  v_grade_max := coalesce(
    v_grade_max,
    p_grade_max,
    (select greatest(1, least(3, u.grade - 6))::smallint from public.users u where u.id = v_uid),
    3
  );

  -- やりかけが残っていたら、そこで終わりにする（記録は作らない）
  update public.drill_sessions
     set finished = true, ended_at = now()
   where student_id = v_uid and not finished;

  select count(*) into v_pool
    from private.drill_pool(v_uid, v_subject, v_grade_max, v_mode, v_category);
  if v_pool = 0 then
    raise exception 'no_questions';
  end if;

  insert into public.drill_sessions (club_id, student_id, subject, mode, category, grade_max, total, user_task_id)
  values (v_club_id, v_uid, v_subject, v_mode, v_category, v_grade_max,
          least(v_total, v_pool)::smallint, p_user_task_id)
  returning * into v_session;

  return jsonb_build_object(
    'session_id', v_session.id,
    'subject', v_session.subject,
    'mode', v_session.mode,
    'category', v_session.category,
    'total', v_session.total,
    'answered', 0,
    'correct', 0,
    'question', private.drill_question_json(v_session)
  );
end;
$$;
revoke all on function public.start_drill(text, text, text, smallint, smallint, uuid) from public, anon;
grant execute on function public.start_drill(text, text, text, smallint, smallint, uuid) to authenticated;
