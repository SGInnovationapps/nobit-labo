-- 仕様書 v2.0 12-1：範囲指定クイズ（範囲の保存・単元の複数・まちがえた問題を先に・合格ライン・前回より・復習クイズ）
begin;
select plan(42);

-- r1 講師（教室Q）、r2 管理者（教室Q）、r3・r4 生徒（教室Q）、r7 講師（教室R）
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.test'), ('00000000-0000-0000-0000-0000000000b2', 'b2@example.test'),
  ('00000000-0000-0000-0000-0000000000b3', 'b3@example.test'), ('00000000-0000-0000-0000-0000000000b4', 'b4@example.test'),
  ('00000000-0000-0000-0000-0000000000b7', 'b7@example.test');
insert into public.users (id, role, display_name, grade) values
  ('00000000-0000-0000-0000-0000000000b1', 'club_admin', '［講師名］', null),
  ('00000000-0000-0000-0000-0000000000b2', 'club_admin', '［管理者名］', null),
  ('00000000-0000-0000-0000-0000000000b3', 'student', '生徒A', 8),
  ('00000000-0000-0000-0000-0000000000b4', 'student', '生徒B', 8),
  ('00000000-0000-0000-0000-0000000000b7', 'club_admin', '［講師名］R', null);
insert into public.clubs (id, name, org_type) values
  ('11111111-1111-1111-1111-1111111111b1', '［教室名］Q', 'classroom'),
  ('11111111-1111-1111-1111-1111111111b7', '［教室名］R', 'classroom');
insert into public.club_members (club_id, user_id, member_role, status) values
  ('11111111-1111-1111-1111-1111111111b1', '00000000-0000-0000-0000-0000000000b1', 'teacher', 'approved'),
  ('11111111-1111-1111-1111-1111111111b1', '00000000-0000-0000-0000-0000000000b2', 'club_admin', 'approved'),
  ('11111111-1111-1111-1111-1111111111b1', '00000000-0000-0000-0000-0000000000b3', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111b1', '00000000-0000-0000-0000-0000000000b4', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111b7', '00000000-0000-0000-0000-0000000000b7', 'teacher', 'approved');

create temp table k (k text primary key, v text) on commit drop;
grant all on k to authenticated;
create temp table ids (k text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create temp table play (n int primary key, j jsonb) on commit drop;
grant all on play to authenticated;
create temp table ans (id text primary key, answer text, wrong text) on commit drop;
grant all on ans to authenticated;

-- ===== 範囲を保存する =====
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1"}', true); end $$;
-- 数学の教室の問題：単元「一次関数」に3問、「確率」に1問、「図形」に1問
insert into k values ('m1', public.save_club_question('11111111-1111-1111-1111-1111111111b1', null, '数学', '一次関数', 'y = 2x + 1 で x = 1 のとき y は？', '3', array['1', '2', '4']));
insert into k values ('m2', public.save_club_question('11111111-1111-1111-1111-1111111111b1', null, '数学', '一次関数', 'y = 2x + 1 の傾きは？', '2', array['1', '3', '4']));
insert into k values ('m3', public.save_club_question('11111111-1111-1111-1111-1111111111b1', null, '数学', '一次関数', 'y = 2x + 1 の切片は？', '1', array['2', '3', '0']));
insert into k values ('p1', public.save_club_question('11111111-1111-1111-1111-1111111111b1', null, '数学', '確率', 'さいころで1が出る確率は？', '1/6', array['1/2', '1/3', '1/5']));
insert into k values ('g1', public.save_club_question('11111111-1111-1111-1111-1111111111b1', null, '数学', '図形', '三角形の内角の和は？', '180度', array['90度', '270度', '360度']));

insert into ids values ('range', public.save_quiz_range('11111111-1111-1111-1111-1111111111b1', null, ' 2学期期末 数学 ', '数学', array['一次関数', ' 確率 ', '一次関数', '']));
select is((select name || ':' || array_to_string(categories, ',') from public.quiz_ranges where id = (select id from ids where k = 'range')),
  '2学期期末 数学:一次関数,確率', '範囲は名前と単元をそろえて保存する（空と重複を除く）');
select throws_ok($$select public.save_quiz_range('11111111-1111-1111-1111-1111111111b1', null, '2学期期末 数学', '数学', array['図形'])$$,
  '23505', 'duplicate_name', '同じ名前の範囲は2つ作れない');
select throws_ok($$select public.save_quiz_range('11111111-1111-1111-1111-1111111111b1', null, 'x', '数学', array['', ' '])$$,
  '22023', 'invalid_range', '単元のない範囲は作れない');
select throws_ok($$select public.save_quiz_range('11111111-1111-1111-1111-1111111111b7', null, 'x', '数学', array['図形'])$$,
  '42501', 'forbidden', '別の教室の範囲は作れない');
select is((select count(*)::int from public.quiz_ranges), 1, '講師は自教室の範囲を読める');

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2"}', true); end $$;
select is((select count(*)::int from public.quiz_ranges), 0, '教室の管理者は範囲を読まない');
select throws_ok($$select public.save_quiz_range('11111111-1111-1111-1111-1111111111b1', null, 'x', '数学', array['図形'])$$,
  '42501', 'forbidden', '教室の管理者は範囲を作らない');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b7"}', true); end $$;
select is((select count(*)::int from public.quiz_ranges), 0, '別の教室の講師は範囲を読めない');
select throws_ok(format($$select public.archive_quiz_range(%L)$$, (select id from ids where k = 'range')),
  '42501', 'forbidden', '別の教室の範囲は消せない');

-- ===== 範囲から出す =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1"}', true); end $$;
insert into ids values ('from_range', public.create_assignment('11111111-1111-1111-1111-1111111111b1', '期末の範囲 4問', '数学', null, null, null, 'none', null, null, null,
  'quiz', null, null, 4::smallint, null, (select id from ids where k = 'range')));
select is((select array_to_string(quiz_categories, ',') || ':' || quiz_order || ':' || (quiz_range_id = (select id from ids where k = 'range'))::text
             from public.tasks where id = (select id from ids where k = 'from_range')),
  '一次関数,確率:missed_first:true', '範囲の単元を写し、出し方の初期値は「まちがえた問題を先に」');
select is((select quiz_category from public.tasks where id = (select id from ids where k = 'from_range')), null, '単元が2つのときは前の段階の列は空');

-- 範囲を直しても、出した課題は変わらない
select public.save_quiz_range('11111111-1111-1111-1111-1111111111b1', (select id from ids where k = 'range'), '2学期期末 数学', '数学', array['図形']);
select is((select array_to_string(quiz_categories, ',') from public.tasks where id = (select id from ids where k = 'from_range')), '一次関数,確率', '出した課題の単元は写しのまま');
select throws_ok(format($$select public.create_assignment('11111111-1111-1111-1111-1111111111b1', 'x', '英語', null, null, null, 'none', null, null, null, 'quiz', null, null, 4::smallint, null, %L)$$, (select id from ids where k = 'range')),
  '22023', 'invalid_quiz', '教科のちがう範囲では出せない');
select public.archive_quiz_range((select id from ids where k = 'range'));
select throws_ok(format($$select public.create_assignment('11111111-1111-1111-1111-1111111111b1', 'x', '数学', null, null, null, 'none', null, null, null, 'quiz', null, null, 4::smallint, null, %L)$$, (select id from ids where k = 'range')),
  '22023', 'invalid_quiz', '使わなくした範囲では出せない');
select lives_ok($$select public.save_quiz_range('11111111-1111-1111-1111-1111111111b1', null, '2学期期末 数学', '数学', array['図形'])$$,
  '使わなくした範囲と同じ名前で作り直せる');

-- ===== 引数の検査 =====
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111b1', 'x', '数学', null, null, null, 'none', null, null, null, 'report', null, null, null, null, null, null, 80::smallint)$$,
  '22023', 'invalid_quiz', '完了報告に合格ラインは付けない');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111b1', 'x', '数学', null, null, null, 'none', null, null, null, 'quiz', null, null, 3::smallint, array['一次関数'], null, null, 70::smallint)$$,
  '22023', 'invalid_quiz', '合格ラインは60か80だけ');
select throws_ok(format($$select public.create_assignment('11111111-1111-1111-1111-1111111111b1', 'x', '数学', null, null, null, 'none', null, null, null, 'quiz', array[%L], null, null, null, null, 'random')$$, (select v from k where k = 'm1')),
  '22023', 'invalid_quiz', '問題を選んだクイズに出し方は付けない');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111b1', 'x', '数学', null, null, null, 'none', null, null, null, 'quiz', null, null, 3::smallint, array['ない単元'])$$,
  '22023', 'no_questions', '出せる問題がない範囲では出せない');

-- 単元を複数、合格ライン80%、まちがえた問題を先に（一次関数の3問）
insert into ids values ('pass', public.create_assignment('11111111-1111-1111-1111-1111111111b1', '一次関数 合格80', '数学', null, null, null, 'none', null, null, null,
  'quiz', null, null, 3::smallint, array['一次関数'], null, 'missed_first', 80::smallint));
-- 合格ラインなし（確率と図形の2問）
insert into ids values ('plain', public.create_assignment('11111111-1111-1111-1111-1111111111b1', '確率と図形', '数学', null, null, null, 'none', null, null, null,
  'quiz', null, null, 2::smallint, array['確率', '図形'], null, 'random'));
select is((select c -> 'quiz_categories' from jsonb_array_elements(public.assignment_board('11111111-1111-1111-1111-1111111111b1') -> 'tasks') c where c ->> 'id' = (select id::text from ids where k = 'plain')),
  '["確率", "図形"]'::jsonb, '進捗の表に単元（複数）');
select is((select (c ->> 'quiz_pass_rate')::int from jsonb_array_elements(public.assignment_board('11111111-1111-1111-1111-1111111111b1') -> 'tasks') c where c ->> 'id' = (select id::text from ids where k = 'pass')),
  80, '進捗の表に合格ライン');

-- ===== 生徒が解く：合格ラインに届かない → 記録はつくが完了しない → やり直し =====
reset role;
insert into ans select q.id, q.answer, q.distractors[1] from public.questions q where q.id in (select v from k);
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b3"}', true); end $$;
select public.sync_today_tasks();
insert into ids values ('ut_pass', (select ut.id from public.user_tasks ut where ut.task_id = (select id from ids where k = 'pass')));
insert into ids values ('ut_plain', (select ut.id from public.user_tasks ut where ut.task_id = (select id from ids where k = 'plain')));

insert into play values (1, public.start_quiz((select id from ids where k = 'ut_pass')));
select is((select (j ->> 'total')::int || ':' || (j ->> 'pass_rate') || ':' || coalesce(j ->> 'previous_correct', 'null') from play where n = 1), '3:80:null', '3問・合格ライン80・前回なし');
select ok((select (select array_agg(c) from unnest(question_ids) c) <@ array[(select v from k where k = 'm1'), (select v from k where k = 'm2'), (select v from k where k = 'm3')]
             from public.drill_sessions where id = (select (j ->> 'session_id')::uuid from play where n = 1)), '出る問題は範囲の単元だけ');

-- m2 だけまちがえる（2/3＝67% < 80%）
create temp table q1 (n int primary key, id text) on commit drop;
grant all on q1 to authenticated;
insert into q1 select s.n, s.id from public.drill_sessions d, unnest(d.question_ids) with ordinality as s(id, n) where d.id = (select (j ->> 'session_id')::uuid from play where n = 1);
select public.answer_drill((select (j ->> 'session_id')::uuid from play where n = 1), q.id,
         case when q.id = (select v from k where k = 'm2') then a.wrong else a.answer end)
  from q1 q join ans a on a.id = q.id where q.n < 3 order by q.n;
insert into play values (2, (select public.answer_drill((select (j ->> 'session_id')::uuid from play where n = 1), q.id,
         case when q.id = (select v from k where k = 'm2') then a.wrong else a.answer end)
  from q1 q join ans a on a.id = q.id where q.n = 3));
select is((select (j -> 'result' ->> 'passed') || ':' || (j -> 'result' ->> 'via') from play where n = 2), 'false:tag', '届かなかったら、教科の記録になる');
select ok((select completed_at is null from public.user_tasks where id = (select id from ids where k = 'ut_pass')), '課題は完了にならない');
select is((select count(*)::int from public.study_records where kind = 'tag' and subject = '数学'), 1, '学習の記録は残る（できなかった日にしない）');
select is((select (public.drill_result((select (j ->> 'session_id')::uuid from play where n = 1)) ->> 'pass_rate')::int), 80, '結果の画面に合格ライン');

-- 1回目は1時間前に解いたことにする（同じトランザクションの中では now() が同じため）
reset role;
update public.drill_sessions set started_at = started_at - interval '1 hour', ended_at = ended_at - interval '1 hour'
 where id = (select (j ->> 'session_id')::uuid from play where n = 1);
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b3"}', true); end $$;
-- やり直す：まちがえた m2 が先に出る
insert into play values (3, public.start_quiz((select id from ids where k = 'ut_pass')));
select isnt((select j ->> 'session_id' from play where n = 3), (select j ->> 'session_id' from play where n = 1), 'やり直しは新しい回');
select is((select j -> 'question' ->> 'id' from play where n = 3), (select v from k where k = 'm2'), 'まちがえた問題が1問目');
select is((select (j ->> 'previous_correct')::int from play where n = 3), 2, '前回の正解数が出る');

delete from q1;
insert into q1 select s.n, s.id from public.drill_sessions d, unnest(d.question_ids) with ordinality as s(id, n) where d.id = (select (j ->> 'session_id')::uuid from play where n = 3);
select public.answer_drill((select (j ->> 'session_id')::uuid from play where n = 3), q.id, a.answer)
  from q1 q join ans a on a.id = q.id where q.n < 3 order by q.n;
insert into play values (4, (select public.answer_drill((select (j ->> 'session_id')::uuid from play where n = 3), q.id, a.answer)
  from q1 q join ans a on a.id = q.id where q.n = 3));
select is((select (j -> 'result' ->> 'passed') || ':' || (j -> 'result' ->> 'via') || ':' || (j -> 'result' ->> 'previous_correct') from play where n = 4),
  'true:task:2', '届いたら課題の完了。前回は2問');
select ok((select completed_at is not null from public.user_tasks where id = (select id from ids where k = 'ut_pass')), '課題が完了になる');
select is((select (public.drill_result((select (j ->> 'session_id')::uuid from play where n = 3)) ->> 'previous_correct')::int), 2, '結果の画面に前回の正解数');

-- ===== 合格ラインなしのクイズで1問まちがえる → 完了 =====
insert into play values (5, public.start_quiz((select id from ids where k = 'ut_plain')));
select ok((select (select array_agg(c) from unnest(question_ids) c) <@ array[(select v from k where k = 'p1'), (select v from k where k = 'g1')]
             from public.drill_sessions where id = (select (j ->> 'session_id')::uuid from play where n = 5)), '2つの単元から出る');
delete from q1;
insert into q1 select s.n, s.id from public.drill_sessions d, unnest(d.question_ids) with ordinality as s(id, n) where d.id = (select (j ->> 'session_id')::uuid from play where n = 5);
select public.answer_drill((select (j ->> 'session_id')::uuid from play where n = 5), q.id,
         case when q.id = (select v from k where k = 'p1') then a.wrong else a.answer end)
  from q1 q join ans a on a.id = q.id order by q.n;
select ok((select completed_at is not null from public.user_tasks where id = (select id from ids where k = 'ut_plain')), '合格ラインがなければ、全問に答えたら完了');

-- ===== 復習クイズ =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2"}', true); end $$;
select throws_ok(format($$select public.create_review_quiz(%L, '00000000-0000-0000-0000-0000000000b3')$$, (select id from ids where k = 'plain')),
  '42501', 'forbidden', '教室の管理者は復習クイズを出さない');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1"}', true); end $$;
select throws_ok(format($$select public.create_review_quiz(%L, '00000000-0000-0000-0000-0000000000b3')$$, (select id from ids where k = 'pass')),
  '22023', 'no_missed', '最後の回で全問正解なら、復習クイズは出せない');
select throws_ok(format($$select public.create_review_quiz(%L, '00000000-0000-0000-0000-0000000000b4')$$, (select id from ids where k = 'plain')),
  '22023', 'no_missed', 'まだ解いていない生徒には出せない');
insert into ids values ('review', public.create_review_quiz((select id from ids where k = 'plain'), '00000000-0000-0000-0000-0000000000b3'));
select is((select array_agg(question_id order by position) from public.task_questions where task_id = (select id from ids where k = 'review')),
  array[(select v from k where k = 'p1')], '復習クイズは、まちがえた問題だけ');
select is((select title || ':' || (due_on - starts_on)::text from public.tasks where id = (select id from ids where k = 'review')), '確率と図形 復習:7', '題名に「復習」、期限は7日後');
select is((select array_agg(student_id) from public.task_recipients where task_id = (select id from ids where k = 'review')),
  array['00000000-0000-0000-0000-0000000000b3'::uuid], 'その生徒にだけ出す');

-- 生徒Bには届かない
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b4"}', true); end $$;
select public.sync_today_tasks();
select is((select count(*)::int from public.user_tasks where task_id = (select id from ids where k = 'review')), 0, 'ほかの生徒には届かない');

select * from finish();
rollback;
