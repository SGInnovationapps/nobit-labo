-- β版の試験運用で見る数字（運営が Supabase の SQL Editor で実行する。読むだけで、何も書き換えない）
-- 仕様書 9章：見る指標は、アプリの起動数ではなく、学習記録をした生徒の割合・週あたりの学習日数・タイマーの利用率・アラート後の学習再開率
-- 週は月曜〜日曜（JST）。生徒数は、いま承認済みの生徒（承認待ち・退会は数えない）。
-- クエリは、1つずつ選んで実行する。4〜6 は管理画面の「計測」（運営のみ）と同じ数字。

-- ■ 1. クラブ・週ごとの記録（直近8週、新しい週から）
with weeks as (
  select (date_trunc('week', private.jst_today()::timestamp)::date - 7 * n) as week_start
  from generate_series(0, 7) as n
), students as (
  select cm.club_id, cm.user_id
  from public.club_members cm
  join public.users u on u.id = cm.user_id and u.role = 'student'
  where cm.member_role = 'student' and cm.status = 'approved'
)
select
  c.name as クラブ,
  w.week_start as 週の初め,
  count(distinct s.user_id) as 生徒,
  count(distinct o.student_id) as 開いた生徒,
  count(distinct a.student_id) as 記録した生徒,
  round(100.0 * count(distinct a.student_id) / nullif(count(distinct s.user_id), 0)) as 記録した割合_pct,
  round(count(distinct a.id)::numeric / nullif(count(distinct s.user_id), 0), 1) as 学習日数_平均,
  count(distinct r.student_id) as タイマーを使った生徒,
  round(100.0 * count(distinct r.student_id) / nullif(count(distinct s.user_id), 0)) as タイマー利用_pct
from public.clubs c
cross join weeks w
left join students s on s.club_id = c.id
left join public.app_opens o
  on o.student_id = s.user_id and o.club_id = c.id and o.opened_on between w.week_start and w.week_start + 6
left join public.daily_activity a
  on a.student_id = s.user_id and a.club_id = c.id and a.activity_date between w.week_start and w.week_start + 6
left join public.study_records r
  on r.student_id = s.user_id and r.club_id = c.id and r.kind = 'timer' and r.record_date between w.week_start and w.week_start + 6
group by c.name, w.week_start
order by c.name, w.week_start desc;

-- ■ 2. アラートの種類ごとの、連絡後の学習再開（直近28日に連絡したもの）
select
  a.kind as 種類,
  count(*) as 連絡した,
  count(*) filter (where a.resumed_after_contact) as 再開した,
  round(100.0 * count(*) filter (where a.resumed_after_contact) / nullif(count(*), 0)) as 再開率_pct,
  count(*) filter (where a.status = 'contacted') as まだ再開待ち
from public.alerts a
where a.contacted_at >= now() - interval '28 days'
group by a.kind
order by 連絡した desc;

-- ■ 3. 画面のエラー（直近14日、日ごと）。多い文面は、管理画面の対応アラートの上で開いて確かめる
select
  private.jst_date(e.last_at) as 日付,
  e.app as 画面,
  count(*) as 種類の数,
  sum(e.repeats) as 回数,
  count(distinct e.user_id) as 人数
from public.client_errors e
where e.last_at >= now() - interval '14 days'
group by 1, 2
order by 1 desc, 2;

-- ■ 4. 登録週ごとの継続（仕様書 v1.9 11章）。継続＝登録した週から数えて、その週に1日以上学習した生徒
--    null は、その週がまだ終わっていない。クラブを絞るときは null をクラブの id（'…'::uuid）にする
select
  cohort_week as 登録週,
  students as 生徒,
  week1 as 週1, round(100.0 * week1 / nullif(students, 0)) as 週1_pct,
  week2 as 週2, round(100.0 * week2 / nullif(students, 0)) as 週2_pct,
  week4 as 週4, round(100.0 * week4 / nullif(students, 0)) as 週4_pct,
  week8 as 週8, round(100.0 * week8 / nullif(students, 0)) as 週8_pct
from private.retention_cohorts(null, 12);

-- ■ 5. 開いた日と学習した日（仮説5：開くまでの手数）。開いただけの日は学習に数えない
select
  week_start as 週の初め,
  students_opened as 開いた生徒,
  open_days as 開いた日_人日,
  study_days as 学習した日_人日,
  open_only_days as 開いただけ_人日,
  round(100.0 * open_only_days / nullif(open_days, 0)) as 開いただけ_pct,
  median_minutes_to_record as 最初の記録まで_分_中央値
from private.weekly_open_metrics(null, 8);

-- ■ 6. 施策の前後（施策を入れた日の前14日と後14日の、生徒1人あたりの週の学習日数）
select
  c.name as クラブ,
  e.started_on as 入れた日,
  e.hypothesis as 仮説,
  e.title as 施策,
  e.before_students as 前_生徒, e.before_days_per_week as 前_週の学習日数,
  e.after_students as 後_生徒, e.after_days_per_week as 後_週の学習日数,
  e.after_days as 後_経過日数
from private.intervention_effects(null) e
join public.clubs c on c.id = e.club_id
order by e.started_on desc, c.name;
