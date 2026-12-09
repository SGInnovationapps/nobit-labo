-- 仕様書 v1.9 11章 D：4択クイズの課題（教室の問題・出す・解く・続き・完了・正解数・見える範囲）
begin;
select plan(51);

-- q1 講師（教室Q）、q2 管理者（教室Q）、q3・q4 生徒（教室Q、中1・中2）、q7 講師（教室R）、q8 生徒（教室R）
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.test'), ('00000000-0000-0000-0000-0000000000a2', 'a2@example.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'a3@example.test'), ('00000000-0000-0000-0000-0000000000a4', 'a4@example.test'),
  ('00000000-0000-0000-0000-0000000000a7', 'a7@example.test'), ('00000000-0000-0000-0000-0000000000a8', 'a8@example.test');
insert into public.users (id, role, display_name, grade) values
  ('00000000-0000-0000-0000-0000000000a1', 'club_admin', '［講師名］', null),
  ('00000000-0000-0000-0000-0000000000a2', 'club_admin', '［管理者名］', null),
  ('00000000-0000-0000-0000-0000000000a3', 'student', '生徒A', 7),
  ('00000000-0000-0000-0000-0000000000a4', 'student', '生徒B', 8),
  ('00000000-0000-0000-0000-0000000000a7', 'club_admin', '［講師名］R', null),
  ('00000000-0000-0000-0000-0000000000a8', 'student', '生徒C', 7);
insert into public.clubs (id, name, org_type) values
  ('11111111-1111-1111-1111-1111111111a1', '［教室名］Q', 'classroom'),
  ('11111111-1111-1111-1111-1111111111a7', '［教室名］R', 'classroom');
insert into public.club_members (club_id, user_id, member_role, status) values
  ('11111111-1111-1111-1111-1111111111a1', '00000000-0000-0000-0000-0000000000a1', 'teacher', 'approved'),
  ('11111111-1111-1111-1111-1111111111a1', '00000000-0000-0000-0000-0000000000a2', 'club_admin', 'approved'),
  ('11111111-1111-1111-1111-1111111111a1', '00000000-0000-0000-0000-0000000000a3', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111a1', '00000000-0000-0000-0000-0000000000a4', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111a7', '00000000-0000-0000-0000-0000000000a7', 'teacher', 'approved'),
  ('11111111-1111-1111-1111-1111111111a7', '00000000-0000-0000-0000-0000000000a8', 'student', 'approved');

-- 共通の問題バンクから、英語の2問（同じ単元）と、その単元の名前
create temp table k (k text primary key, v text) on commit drop;
grant all on k to authenticated;
insert into k
select 'b' || row_number() over (order by q.id), q.id
  from (select q.id from public.questions q
         where q.active and q.subject = '英語'
           and q.category = (select min(category) from public.questions where subject = '英語' and active and grade = 1)
         order by q.id limit 2) q;
insert into k values ('cat', (select min(category) from public.questions where subject = '英語' and active and grade = 1));
-- 答え（画面からは読めないので、ここで控えておく）
create temp table many (ids text[]) on commit drop;
grant all on many to authenticated;
insert into many select array_agg(id) from (select id from public.questions where subject = '英語' and owner_club_id is null and active limit 31) q;
create temp table ans (id text primary key, answer text, wrong text) on commit drop;
grant all on ans to authenticated;

select throws_ok($$insert into public.questions (id, subject, grade, category, body, answer, distractors) values ('x_math', '数学', 1, 'x', 'x', 'a', array['b','c','d'])$$,
  '23514', null, '共通の問題バンクに数学は入れない');

-- ===== 教室の問題を作る =====
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', true); end $$;
insert into k values ('c1', public.save_club_question('11111111-1111-1111-1111-1111111111a1', null, '英語', 'Unit 5 単語', 'I ___ to the park yesterday.', 'went', array['go', 'goes', 'going'], 'yesterday があるので過去形。'));
insert into k values ('c2', public.save_club_question('11111111-1111-1111-1111-1111111111a1', null, '数学', '連立方程式', 'x + y = 5, x - y = 1 のとき x は？', '3', array['2', '4', '1']));
select ok((select v from k where k = 'c1') like 'c\_%', '教室の問題の id は c_ で始まる');
select throws_ok($$select public.save_club_question('11111111-1111-1111-1111-1111111111a1', null, '英語', 'x', 'x', 'went', array['go', 'went', 'going'])$$,
  '22023', 'invalid_choices', '同じ選択肢が2つある問題は作れない');
select throws_ok($$select public.save_club_question('11111111-1111-1111-1111-1111111111a1', null, '英語', 'x', 'x', 'a', array['b', '  ', 'c'])$$,
  '22023', 'invalid_choices', '空の選択肢は作れない');
select throws_ok($$select public.save_club_question('11111111-1111-1111-1111-1111111111a7', null, '英語', 'x', 'x', 'a', array['b', 'c', 'd'])$$,
  '42501', 'forbidden', '別の教室の問題は作れない');
select is(public.club_question_count('11111111-1111-1111-1111-1111111111a1'), 2, '教室の問題は2問');
select is((select count(*)::int from public.quiz_questions('11111111-1111-1111-1111-1111111111a1', '英語', 'Unit 5 単語')), 1, '単元で探せる');
select is((select source from public.quiz_questions('11111111-1111-1111-1111-1111111111a1', '英語', null, 'club')), 'club', '教室の問題の出典は club');
select ok((select count(*) from public.quiz_questions('11111111-1111-1111-1111-1111111111a1', '英語', null, 'bank')) > 0, '共通の問題バンクも探せる');
select is((select club from public.quiz_categories('11111111-1111-1111-1111-1111111111a1', '数学') where category = '連立方程式'), 1, '単元の一覧に教室の問題の数');

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a7"}', true); end $$;
select is((select count(*)::int from public.quiz_questions('11111111-1111-1111-1111-1111111111a7', '英語', null, 'club')), 0, '別の教室の講師には、この教室の問題は出ない');
select throws_ok($$select public.quiz_questions('11111111-1111-1111-1111-1111111111a1', '英語')$$, '42501', 'forbidden', '別の教室の問題は探せない');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2"}', true); end $$;
select throws_ok($$select public.quiz_questions('11111111-1111-1111-1111-1111111111a1', '英語')$$, '42501', 'forbidden', '教室の管理者は問題の画面を使わない');

-- ===== クイズの課題を出す =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', true); end $$;
create temp table ids (k text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
insert into ids values
  ('pick', public.create_assignment('11111111-1111-1111-1111-1111111111a1', 'Unit 5 単語チェック', '英語', null, null, null, 'none', null, null, null,
     'quiz', array[(select v from k where k = 'b1'), (select v from k where k = 'c1'), (select v from k where k = 'b2'), (select v from k where k = 'b1')])),
  ('auto', public.create_assignment('11111111-1111-1111-1111-1111111111a1', '毎日の単語', '英語', null, null, null, 'daily', null, array[7]::smallint[], null,
     'quiz', null, (select v from k where k = 'cat'), 5::smallint));

select is((select array_agg(question_id order by position) from public.task_questions where task_id = (select id from ids where k = 'pick')),
  array[(select v from k where k = 'b1'), (select v from k where k = 'c1'), (select v from k where k = 'b2')], '選んだ問題は選んだ順に3問（同じ問題は1回）');
select is((select task_type || ':' || reward_coins from public.tasks where id = (select id from ids where k = 'pick')), 'quiz:10', 'クイズの課題も10コイン');
select is((select quiz_total from public.tasks where id = (select id from ids where k = 'auto')), 5::smallint, 'おまかせは問題数を持つ');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111a1', 'x', '英語', null, null, null, 'none', null, null, null, 'report', array['x'])$$,
  '22023', 'invalid_quiz', '完了報告には問題を付けない');
select throws_ok(format($$select public.create_assignment('11111111-1111-1111-1111-1111111111a1', 'x', '数学', null, null, null, 'none', null, null, null, 'quiz', array[%L])$$, (select v from k where k = 'c1')),
  '22023', 'invalid_quiz', '教科のちがう問題は選べない');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111a1', 'x', '英語', null, null, null, 'none', null, null, null, 'quiz', (select ids from many))$$,
  '22023', 'invalid_quiz', '31問は出せない');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111a1', 'x', '国語', null, null, null, 'none', null, null, null, 'quiz', null, null, 5::smallint)$$,
  '22023', 'no_questions', '出せる問題がない教科のおまかせは出せない');

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a7"}', true); end $$;
select throws_ok(format($$select public.create_assignment('11111111-1111-1111-1111-1111111111a7', 'x', '英語', null, null, null, 'none', null, null, null, 'quiz', array[%L])$$, (select v from k where k = 'c1')),
  '22023', 'invalid_quiz', 'ほかの教室の問題は選べない');

-- ===== 生徒が解く =====
reset role;
insert into ans select q.id, q.answer, q.distractors[1] from public.questions q where q.id in (select v from k);
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a3"}', true); end $$;
select public.sync_today_tasks();
insert into ids values ('ut', (select ut.id from public.user_tasks ut where ut.task_id = (select id from ids where k = 'pick')));
insert into ids values ('ut_auto', (select ut.id from public.user_tasks ut where ut.task_id = (select id from ids where k = 'auto')));
select is((select count(*)::int from public.task_questions), 0, '生徒は選んだ問題の表を読めない');
select is((select quiz_count from public.my_assignment_info() where user_task_id = (select id from ids where k = 'ut')), 3, 'ホームにクイズの問題数が出る');
select throws_ok(format($$select public.complete_task(%L)$$, (select id from ids where k = 'ut')), 'P0001', 'quiz_task_needs_quiz', '「完了」ボタンからは完了しない');
select throws_ok(format($$select public.start_study_timer('英語', null, %L)$$, (select id from ids where k = 'ut')), 'P0001', 'quiz_task_needs_quiz', 'タイマーからも完了しない');

create temp table play (n int primary key, j jsonb) on commit drop;
grant all on play to authenticated;
insert into play values (1, public.start_quiz((select id from ids where k = 'ut')));
select is((select (j ->> 'total')::int from play where n = 1), 3, '3問のクイズが始まる');
select is((select j -> 'question' ->> 'id' from play where n = 1), (select v from k where k = 'b1'), '1問目は選んだ順の1問目');
select is((select jsonb_array_length(j -> 'question' -> 'choices') from play where n = 1), 4, '選択肢は4つ');
select ok(not ((select j -> 'question' from play where n = 1) ? 'answer'), '正解は画面に渡さない');
select throws_ok(format($$select public.answer_drill(%L, %L, 'x')$$, (select j ->> 'session_id' from play where n = 1), (select v from k where k = 'c2')),
  'P0001', 'question_out_of_range', '出していない問題には答えられない');
select is((public.answer_drill((select (j ->> 'session_id')::uuid from play where n = 1), (select v from k where k = 'b1'), (select answer from ans where id = (select v from k where k = 'b1'))) ->> 'correct'), 'true', '1問目に正解');

-- 途中で閉じて、もう一度開くと続きから
insert into play values (2, public.start_quiz((select id from ids where k = 'ut')));
select is((select j ->> 'session_id' from play where n = 2), (select j ->> 'session_id' from play where n = 1), 'もう一度開くと同じ回の続き');
select is((select (j ->> 'answered')::int || ':' || (j -> 'question' ->> 'id') from play where n = 2), '1:' || (select v from k where k = 'c1'), '答えた数と、次の問題（教室の問題）');
select public.answer_drill((select (j ->> 'session_id')::uuid from play where n = 1), (select v from k where k = 'c1'), (select wrong from ans where id = (select v from k where k = 'c1')));
insert into play values (3, public.answer_drill((select (j ->> 'session_id')::uuid from play where n = 1), (select v from k where k = 'b2'), (select answer from ans where id = (select v from k where k = 'b2'))));
select is((select (j ->> 'finished') || ':' || (j ->> 'correct_count') from play where n = 3), 'true:2', '3問に答えて 2/3');
select is((select (j -> 'result' ->> 'via') || ':' || (j -> 'result' ->> 'task_coins') from play where n = 3), 'task:10', '全問に答えたら課題の完了（10コイン）');
select ok((select completed_at is not null from public.user_tasks where id = (select id from ids where k = 'ut')), '課題が完了になる');
select is((select count(*)::int from public.study_records where kind = 'tag'), 0, 'クイズでは教科の記録を別に作らない');
select is((select jsonb_array_length(public.drill_result((select (j ->> 'session_id')::uuid from play where n = 1)) -> 'missed')), 1, '結果に、まちがえた問題が1問');
select throws_ok(format($$select public.start_quiz(%L)$$, (select id from ids where k = 'ut')), 'P0001', 'already_completed', '完了したクイズは解き直さない');

-- おまかせ：始めるときに問題を選ぶ（その単元の問題数まで）
insert into play values (4, public.start_quiz((select id from ids where k = 'ut_auto')));
select is((select (j ->> 'total')::int from play where n = 4), 5, 'おまかせは5問');

-- ドリルには教室の問題を出さない
select throws_ok($$select public.start_drill('英語', 'unit', 'Unit 5 単語', 3::smallint, 10::smallint)$$, 'P0001', 'no_questions', 'ドリルの単元に教室の問題は出ない');

-- ===== 講師が見る =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', true); end $$;
select is((select c ->> 'quiz_correct' || '/' || (c ->> 'quiz_total') from jsonb_array_elements(public.assignment_board('11111111-1111-1111-1111-1111111111a1') -> 'cells') c where c ->> 'completed_at' is not null), '2/3', '進捗の表のマスは 2/3');
select is((select (t ->> 'quiz_count')::int from jsonb_array_elements(public.assignment_board('11111111-1111-1111-1111-1111111111a1') -> 'tasks') t where t ->> 'id' = (select id::text from ids where k = 'pick')), 3, '課題の一覧に問題数');
create temp table res (j jsonb) on commit drop;
grant all on res to authenticated;
insert into res values (public.quiz_task_result((select id from ids where k = 'pick')));
select is((select (j ->> 'finished')::int from res), 1, '解き終えた生徒は1人');
select is((select array_agg((q ->> 'correct')::int order by (q ->> 'position')::int) from res, jsonb_array_elements(j -> 'questions') q), array[1, 0, 1], '問題ごとの正解数');
select is((select s -> 'missed' ->> 0 from res, jsonb_array_elements(j -> 'students') s), (select v from k where k = 'c1'), '生徒ごとのまちがえた問題');

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2"}', true); end $$;
select throws_ok(format($$select public.quiz_task_result(%L)$$, (select id from ids where k = 'pick')), '42501', 'forbidden', '教室の管理者はクイズの正誤を見ない');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a7"}', true); end $$;
select throws_ok(format($$select public.quiz_task_result(%L)$$, (select id from ids where k = 'pick')), '42501', 'forbidden', '別の教室の講師は見られない');

-- ===== 問題を直す・使わない =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', true); end $$;
select throws_ok(format($$select public.save_club_question('11111111-1111-1111-1111-1111111111a1', %L, '英語', 'Unit 5 単語', 'x', 'a', array['b', 'c', 'd'])$$, (select v from k where k = 'c1')),
  '55000', 'question_in_use', '生徒が答えた問題は直さない');
select lives_ok(format($$select public.save_club_question('11111111-1111-1111-1111-1111111111a1', %L, '数学', '連立方程式', 'x + y = 7, x - y = 1 のとき x は？', '4', array['3', '5', '6'])$$, (select v from k where k = 'c2')),
  'まだ答えていない問題は直せる');
select public.archive_club_question((select v from k where k = 'c2'));
select throws_ok(format($$select public.create_assignment('11111111-1111-1111-1111-1111111111a1', 'x', '数学', null, null, null, 'none', null, null, null, 'quiz', array[%L])$$, (select v from k where k = 'c2')),
  '22023', 'invalid_quiz', '使わないことにした問題は選べない');

select * from finish();
rollback;
