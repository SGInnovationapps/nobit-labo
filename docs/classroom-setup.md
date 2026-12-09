# 学習教室と講師の課題（仕様書 v1.9 11章 B）の反映と使い方

## 反映の順番

1. この PR を main にマージする（Cloudflare が画面をビルドして公開する）。
   新しい画面は、DB に新しい列や関数がまだなくても、これまでどおり動くように作ってある
   （教室・講師の画面は、DB を反映するまで使えないだけ）。
2. 手元（リポジトリのルート）で DB を反映する。

   ```sh
   git checkout main && git pull
   npx supabase db push --include-all
   ```

   足すのは `supabase/migrations/20261210100000_classroom_teacher_tasks.sql` の1本。
3. Edge Function `club-admin` を出し直す（講師の追加・解除のため）。

   ```sh
   npx supabase functions deploy club-admin
   ```

   フラグは `docs/beta-setup.md` の club-admin と同じ。

## 反映したあとの確かめ方（SQL Editor）

```sql
select org_type, count(*) from public.clubs group by 1;                       -- 既存はすべて club
select version, org_type from public.consent_scope_versions order by version; -- 4 だけ classroom
select count(*) from public.tasks where kind = 'assigned' and created_by_role is null; -- 0
```

## 教室を始める

1. 管理画面の「クラブ設定」→「クラブ・教室を追加する」で「学習教室」を選び、教室名を入れて追加する（種類はあとから変えない）。
2. 同じ画面の「教室の管理者と講師」で、役割「講師」を選んでメールアドレスと表示名を入れる。
   表示名は、生徒のホームの課題に「出した人」「［講師名］が見た」として出る。1人が管理者と講師を兼ねられる。
3. 招待QR・招待リンクは体操クラブと同じ。教室の生徒の保護者同意は版 4（講師が見られる範囲・通知を含む）になる。

## 講師ができること

- 課題：完了報告の課題を、教室の全員・学年・選んだ生徒に出す。メモは1,000字まで（ホームでは1行目だけ）。報酬は10コイン。
- 課題の進捗：生徒×課題の表。完了時刻、空白（まだ）、期限切れ、—（出していない）。完了に「見たよ」を1件ずつ、またはまとめて付ける。
- 生徒一覧・生徒の詳細：自教室の承認済みの生徒の記録の帯と完了した課題（閲覧だけ）。

講師が見ないもの：教科の内訳、生徒が書いた内容、自由登録の中身、コイン。所属の承認と日程は教室の管理者の役目。

## 報酬の上限

配信タスク（運営の配信と講師の課題）の報酬は、1人1日30コインまで。超えた分の完了は記録されるが、タスクのコインは付かない（学習した日の1コインは付く）。
