---
name: non-null-assertion
description: non-null assertion（TS の `!`、Rust の `.unwrap()/.expect()`、Kotlin の `!!`、Swift の `!/as!/try!`、Dart の `!`、C# の `!`）を書く・編集するときに必ず使用するスキル。書く前に「そもそも別の書き方で済まないか」を検討し、それでも書くなら「なぜ安全か」の根拠を必ずインラインコメントで添える。「!を付けて」「non-null assertion」「unwrap」「強制アンラップ」「!!」「as!」「assert non null」などのトリガーで使用。
---

# Non-Null Assertion Safety

non-null assertion を書く・編集するなら、このスキルを通す。「型エラーが消えたから OK」と安易に `!` を挿入するのは、Claude が最も犯しやすいバグ要因の一つ。書いた瞬間は通るが、根拠が言語化されていないと invariant が崩れた瞬間にクラッシュする。**書く前に代替を検討**し、**それでも書くなら「なぜ安全か」を必ずインラインコメントで添える**。

## いつ使うか

**non-null assertion を新規に書く・既存のものを編集・移動・複製するすべての作業で発動する。** ファイル全体の網羅監査は対象外（**今回触っていない `!` は放置**）。触った行・追加した行だけが検査対象。

トリガーになる言語シンタックス:

| 言語 | シンタックス |
|---|---|
| TypeScript | `value!`、`value!.foo`、`as NonNullable<T>` |
| Rust | `.unwrap()`、`.expect("...")`、`.unwrap_or_else(\|\| unreachable!())` |
| Kotlin | `value!!` |
| Swift | `value!`、`as!`、`try!` |
| Dart | `value!` |
| C# | `value!`（null-forgiving operator） |

「null チェック関数の戻り値だから」「呼び出し側で必ず非 null を渡している」も `!` のトリガー。**型システムに表現されていない invariant に依存する書き方すべて** が対象。

## ステップ 1: そもそも書かずに済まないか検討

`!` は最後の手段。優先順位の高い順に代替を検討する。**スキップする場合は理由を報告に明記する。沈黙してスキップしない。**

### 1-1. 型 narrowing（早期 return / throw）

```ts
// BAD
function greet(user: User | null) {
  console.log(user!.name);
}

// GOOD
function greet(user: User | null) {
  if (!user) throw new Error("user required");
  console.log(user.name); // narrowing で ! 不要
}
```

### 1-2. optional chaining / null coalescing

```ts
// BAD
const name = user!.profile!.name;

// GOOD
const name = user?.profile?.name ?? "anonymous";
```

### 1-3. 型修正（根本治療）

戻り値が `T | null` になっている API そのものを、`T` を返すように直せないか。呼び出し元が広範囲なら別 PR に分離してでも検討する。

### 1-4. 言語固有の正攻法

| 言語 | 推奨パターン |
|---|---|
| Rust | `?` 演算子 / `let Some(x) = opt else { return }` / `if let Some(x) = opt` |
| Kotlin | `?.let { ... }` / `?: return` / `requireNotNull(x) { "msg" }` |
| Swift | `guard let x = opt else { return }` / `if let x = opt` |
| Dart | `if (x == null) return;` / `final v = x ?? fallback;` |
| C# | `ArgumentNullException.ThrowIfNull(x)` / pattern matching `is not null` |
| TypeScript | user-defined type guard / `asserts` 述語関数 |

### 1-5. データ構造そのものの見直し

そもそも null を許す設計が正しいか。`Option<T>` 相当の型でラップする / 初期化時に必須化する等。深い議論になるなら **`ideal` skill にバトン**。

これらをすべて検討した上で「`!` を書くしかない」と判断したらステップ 2 へ。

## ステップ 2: 安全性の根拠を言語化

`!` を書くと決めたら、以下のカテゴリのうち **少なくとも 1 つ** に該当することを確認し、根拠を言語化する。1 つも該当しないなら書かない。

### ✅ 認められる根拠カテゴリ

| カテゴリ | 例 |
|---|---|
| **直前のチェックで narrowing 済（が、型システムが追従しない）** | `Map.get` の後の `Map.has` チェック / getter 越し / メソッド呼び出し越し / 別変数経由 |
| **型システムの表現力不足** | regex match groups の `[1]` / `Array.at(0)` で範囲既知 / `JSON.parse` 後の既知スキーマ（zod 等で別途検証済み） |
| **外部契約による保証** | ライブラリ / framework / API 仕様で non-null と明文化されている。仕様 URL or 該当ドキュメント箇所を参照 |
| **ビルド時 / 初期化時の保証** | DI コンテナ注入後 / `@PostConstruct` 後 / lazy init の遅延評価後 / config ロード後 |
| **テスト前提** | `beforeEach` で確実にセットされている test 専用コード。test の前提自体も明記 |

### ❌ 認められない根拠

- 「絶対 null にならないはず」「動いてるから OK」「型エラーが消えたから」
- 「呼び出し側が気をつけているはず」（型で表現されていないなら気休め）
- 「過去にバグったことがないから」

## ステップ 3: コメントの書き方

形式: **「根拠カテゴリ + 検証可能な参照」を 1 行で**。冗長な散文は避ける。可能なら invariant の在処（file:line / 関数名 / 仕様 URL）を含める。

### 言語別の標準形式

```ts
// TypeScript
// non-null: L42 の `assertUser` で narrowing 済
const name = user!.name;

// regex の場合
// non-null: 正規表現に match している以上、group 1 は必ず存在
const id = match![1];
```

```rust
// Rust: unwrap ではなく expect を優先（メッセージ自体が根拠コメントになる）
let config = load_config().expect("config is loaded at startup in main()");

// どうしても unwrap の場合
// SAFETY: env validation at startup ensures DATABASE_URL is set
let url = env::var("DATABASE_URL").unwrap();
```

```kotlin
// Kotlin
// non-null: DI で @Inject 注入されるため null になり得ない
service!!.execute()
```

```swift
// Swift
// non-null: viewDidLoad で必ず初期化される IBOutlet
label!.text = "Hello"
```

```dart
// Dart
// non-null: build() は context が確実に存在する状態でのみ呼ばれる
final theme = Theme.of(context)!;
```

```csharp
// C#
// non-null: SetUp で必ず初期化される
_service!.Execute();
```

### NG 例

```ts
// NG: 根拠になっていない
const x = obj!.foo;  // 絶対 null じゃない
const y = obj!.foo;  // trust me
const z = obj!.foo;  // should not happen
const w = obj!.foo;  // TODO: 後で直す
```

## ステップ 4: 完了後の検査

今回の編集で **追加 / 移動 / 複製した** non-null assertion それぞれについて、以下を機械的に確認する。

1. **コメント有無**: 直近行（または同じ行末）に根拠コメントが付いているか
2. **カテゴリ明示**: コメントがステップ 2 のどのカテゴリに該当するかが読み取れるか
3. **参照の実在**: コメントで参照している invariant（チェック箇所・契約・初期化点）が実在するか目視確認
4. **invariant の生存**: 同じ編集の中で参照先の invariant を変えていないか。変えているなら non-null 保証が壊れていないかを確認
5. **複合式の分解**: `a!.b!.c!` のような連鎖になっていれば、各 `!` の根拠が独立に成立するか確認。難しければ 1 行ずつ分解
6. **既存 `!` の不変**: 今回の編集対象でない行の `!` には触れない（ただし移動・複製したらその時点で対象）

検出 grep の例（追加箇所の確認用）:
- `rg -n '!\.' path/to/changed.ts`
- `rg -n '\.unwrap\(\)' path/to/changed.rs`
- `rg -n '!!' path/to/changed.kt`

スキップする項目があれば理由を報告に明記する。沈黙してスキップしない。

## ステップ 5: 報告

```
## non-null assertion チェック結果

### 追加・編集した assertion
- `path/a.ts:42` — `user!.name`: カテゴリ=narrowing 済 / 参照=L39 の `if (!user) throw`
- `path/b.rs:88` — `.expect("config loaded at startup in main()")`: カテゴリ=ビルド時保証

### 代替で済ませた箇所（! を回避）
- `path/c.ts:120`: optional chaining `?.` に置き換え
- `path/d.kt:30`: `requireNotNull` に置き換え（メッセージ付き例外で fail-fast）

### スキップした検討
- 型修正案: 戻り値型の変更は呼び出し元が 30 箇所に波及するため別 PR に分離

### 触らなかった既存 !
- `legacy/old.ts:200` の既存 `!`: 今回の編集対象外
```

## よくある罠

- **型エラーを黙らせるための `!`**: 根本原因（戻り値型 / nullable 宣言）を直すのが先。`!` は症状の隠蔽でしかない
- **コメントが古くなる**: 参照していた invariant が後で変わると安全保証が崩れる。invariant 側を変えたら `!` 側のコメントも見直す → `coherence` で波及検査
- **`unwrap()` を雑に使う**: Rust は `expect("理由")` を最低限のコメント代替として使う。`unwrap()` 単独はテストコード以外では避ける
- **「テストだから」と油断**: テスト前提でも前提が崩れるとテスト自体が無意味化する。`beforeEach` で何を保証しているかを invariant として明記
- **複合式の `!` 連鎖**: `a!.b!.c!` は根拠が分裂する。各段の `!` を独立に正当化できなければ、1 行ずつ分解して narrowing する
- **「null チェック関数」越しの narrowing 漏れ**: `isValid(x)` の戻り値が `boolean` だと TS は narrowing しない。**user-defined type guard (`x is T`) や `asserts x is T` 述語に書き換える** 方が `!` より安全
- **`!` で IDE / lint を黙らせる癖**: lint が `!` を許容している環境では無意識に増殖する。**毎回ステップ 1 から通す** ことで歯止めをかける
- **「すでにあったから踏襲」**: 周辺コードに根拠なしの `!` が並んでいても、自分が追加・編集する行については独立に正当化する。腐ったリンゴをコピーしない

## 他 skill との連携

- **`coherence`** — 編集で `!` の参照する invariant（早期 return、初期化処理、契約箇所）を動かしていないか、coherence の影響範囲チェックと一緒に走らせる。逆に invariant 側を変えるなら、それに依存する `!` を逆引きする
- **`ideal`** — 同じ箇所で `!` が頻発するなら型設計そのものを疑う（nullable をやめる / `Option<T>` で包む / 初期化を必須化する）。設計レベルの議論はこちらに委譲
- **`simplify`** — 「実は narrowing で済む `!`」を removed できないか、変更後コードのレビューで併用
- **`best-practice`** — 言語ごとの推奨パターン（TS の `satisfies` / `asserts`、Rust の `anyhow` + `context`、Kotlin の `requireNotNull` 等）の裏取り
