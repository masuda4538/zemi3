// ===================================================================
// コードエディタ オートコンプリート（構文スニペット・変数/関数・ドット(.)メソッド補完）
// ===================================================================

const PYTHON_KEYWORD_COMPLETIONS = [
    {
        label: 'for i in range():',
        filterKey: 'for',
        kind: 'スニペット',
        kindClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        desc: '決まった回数だけくり返す（0, 1, 2...）',
        insert: 'for i in range($0):\n    ',
        priority: 100
    },
    {
        label: 'for item in list:',
        filterKey: 'for',
        kind: 'スニペット',
        kindClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        desc: 'リストの中身を1つずつ取り出してくり返す',
        insert: 'for item in $0:\n    ',
        priority: 95
    },
    {
        label: 'for',
        filterKey: 'for',
        kind: '構文',
        kindClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
        desc: 'くり返し構文のキーワード',
        insert: 'for $0',
        priority: 85
    },
    {
        label: 'if 条件:',
        filterKey: 'if',
        kind: 'スニペット',
        kindClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        desc: 'もし〜なら処理を実行する',
        insert: 'if $0:\n    ',
        priority: 100
    },
    {
        label: 'if ... else:',
        filterKey: 'if',
        kind: 'スニペット',
        kindClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        desc: '条件に合うとき・合わないときの2分岐',
        insert: 'if $0:\n    \nelse:\n    ',
        priority: 95
    },
    {
        label: 'if ... elif ... else:',
        filterKey: 'if',
        kind: 'スニペット',
        kindClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        desc: '3つ以上に条件を分ける',
        insert: 'if $0:\n    \nelif :\n    \nelse:\n    ',
        priority: 90
    },
    {
        label: 'elif 条件:',
        filterKey: 'elif',
        kind: 'スニペット',
        kindClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        desc: 'そうではなくて、もし〜なら',
        insert: 'elif $0:\n    ',
        priority: 95
    },
    {
        label: 'else:',
        filterKey: 'else',
        kind: 'スニペット',
        kindClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        desc: '上のどれにも当てはまらないとき',
        insert: 'else:\n    $0',
        priority: 95
    },
    {
        label: 'while 条件:',
        filterKey: 'while',
        kind: 'スニペット',
        kindClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        desc: '条件が成り立つあいだくり返す',
        insert: 'while $0:\n    ',
        priority: 95
    },
    {
        label: 'def 関数名():',
        filterKey: 'def',
        kind: 'スニペット',
        kindClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        desc: 'オリジナルの処理（関数）を作る',
        insert: 'def $0():\n    ',
        priority: 95
    },
    {
        label: 'return',
        filterKey: 'return',
        kind: '構文',
        kindClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
        desc: '関数の計算結果を呼び出し元へ返す',
        insert: 'return $0',
        priority: 85
    },
    {
        label: 'import',
        filterKey: 'import',
        kind: '構文',
        kindClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
        desc: '別ファイルや便利な機能（モジュール）を読み込む',
        insert: 'import $0',
        priority: 90
    },
    {
        label: 'from ... import ...',
        filterKey: 'from',
        kind: 'スニペット',
        kindClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        desc: '別ファイルから特定の関数だけ読み込む',
        insert: 'from $0 import ',
        priority: 90
    },
    {
        label: 'try ... except:',
        filterKey: 'try',
        kind: 'スニペット',
        kindClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        desc: 'エラーが起きても止まらずに対処する',
        insert: 'try:\n    $0\nexcept Exception as e:\n    print(e)',
        priority: 85
    },
    {
        label: 'class クラス名:',
        filterKey: 'class',
        kind: 'スニペット',
        kindClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        desc: 'データと処理をまとめた設計図を作る',
        insert: 'class $0:\n    def __init__(self):\n        pass',
        priority: 80
    },
    { label: 'break', filterKey: 'break', kind: '構文', kindClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40', desc: 'くり返しを途中で終了する', insert: 'break$0', priority: 80 },
    { label: 'continue', filterKey: 'continue', kind: '構文', kindClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40', desc: '次のくり返しへスキップする', insert: 'continue$0', priority: 80 },
    { label: 'pass', filterKey: 'pass', kind: '構文', kindClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40', desc: '何もしない仮の処理を置く', insert: 'pass$0', priority: 75 },
    { label: 'True', filterKey: 'True', kind: '値', kindClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40', desc: '「はい / 正しい」を表す値', insert: 'True$0', priority: 80 },
    { label: 'False', filterKey: 'False', kind: '値', kindClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40', desc: '「いいえ / ちがう」を表す値', insert: 'False$0', priority: 80 },
    { label: 'None', filterKey: 'None', kind: '値', kindClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40', desc: '値が空であることを表す', insert: 'None$0', priority: 75 },
    { label: 'and', filterKey: 'and', kind: '演算', kindClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40', desc: '両方とも成り立つ（かつ）', insert: 'and $0', priority: 75 },
    { label: 'or', filterKey: 'or', kind: '演算', kindClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40', desc: 'どちらか成り立つ（または）', insert: 'or $0', priority: 75 },
    { label: 'not', filterKey: 'not', kind: '演算', kindClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40', desc: '条件を反対にする（〜ではない）', insert: 'not $0', priority: 75 },

    // よく使う組み込み関数
    { label: 'print()', filterKey: 'print', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '画面に文字や計算結果を表示する', insert: 'print($0)', priority: 98 },
    { label: 'input()', filterKey: 'input', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: 'キーボードから文字を受け取る', insert: 'input($0)', priority: 92 },
    { label: 'range()', filterKey: 'range', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '連続した数字を作る（for文とよく使う）', insert: 'range($0)', priority: 94 },
    { label: 'str()', filterKey: 'str', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '数字などを文字に変換する', insert: 'str($0)', priority: 94 },
    { label: 'int()', filterKey: 'int', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '文字や小数を整数に変換する', insert: 'int($0)', priority: 94 },
    { label: 'float()', filterKey: 'float', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '文字や整数を小数に変換する', insert: 'float($0)', priority: 86 },
    { label: 'len()', filterKey: 'len', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '文字数やリストの個数を調べる', insert: 'len($0)', priority: 92 },
    { label: 'sum()', filterKey: 'sum', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: 'リストの数字をすべて合計する', insert: 'sum($0)', priority: 88 },
    { label: 'max()', filterKey: 'max', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '一番大きい値を取り出す', insert: 'max($0)', priority: 86 },
    { label: 'min()', filterKey: 'min', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '一番小さい値を取り出す', insert: 'min($0)', priority: 86 },
    { label: 'abs()', filterKey: 'abs', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '絶対値（マイナスを取った数）を求める', insert: 'abs($0)', priority: 82 },
    { label: 'round()', filterKey: 'round', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '小数を丸める（四捨五入に近い処理）', insert: 'round($0)', priority: 82 },
    { label: 'sorted()', filterKey: 'sorted', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '小さい順に並べ替えた新しいリストを作る', insert: 'sorted($0)', priority: 84 },
    { label: 'enumerate()', filterKey: 'enumerate', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '番号と中身をセットで取り出す', insert: 'enumerate($0)', priority: 82 },
    { label: 'list()', filterKey: 'list', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: 'リスト型データを作る', insert: 'list($0)', priority: 84 },
    { label: 'dict()', filterKey: 'dict', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: '辞書型データを作る', insert: 'dict($0)', priority: 82 },
    { label: 'type()', filterKey: 'type', kind: '関数', kindClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', desc: 'データの種類（文字・整数など）を調べる', insert: 'type($0)', priority: 80 },

    // よく import する標準モジュール名
    { label: 'random', filterKey: 'random', kind: 'モジュール', kindClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40', desc: 'ランダムな数や選択を使う標準モジュール', insert: 'random$0', priority: 85 },
    { label: 'math', filterKey: 'math', kind: 'モジュール', kindClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40', desc: '平方根・円周率などの数学モジュール', insert: 'math$0', priority: 85 },
    { label: 'datetime', filterKey: 'datetime', kind: 'モジュール', kindClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40', desc: '日付や時刻を扱う標準モジュール', insert: 'datetime$0', priority: 80 },
    { label: 'json', filterKey: 'json', kind: 'モジュール', kindClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40', desc: 'JSON データの変換モジュール', insert: 'json$0', priority: 78 }
];

// 型・標準モジュール別のドット(.)補完候補
const DOT_COMPLETIONS_BY_TYPE = {
    str: [
        { label: 'split()', filterKey: 'split', kind: '文字列', desc: '区切り文字で分割してリストにする', insert: 'split($0)' },
        { label: 'strip()', filterKey: 'strip', kind: '文字列', desc: '前後の空白や改行を取り除く', insert: 'strip($0)' },
        { label: 'replace(old, new)', filterKey: 'replace', kind: '文字列', desc: '指定した文字を別の文字に置き換える', insert: 'replace($0)' },
        { label: 'upper()', filterKey: 'upper', kind: '文字列', desc: '英字をすべて大文字にする', insert: 'upper()$0' },
        { label: 'lower()', filterKey: 'lower', kind: '文字列', desc: '英字をすべて小文字にする', insert: 'lower()$0' },
        { label: 'join(list)', filterKey: 'join', kind: '文字列', desc: 'リストの文字列をつなげて1つにする', insert: 'join($0)' },
        { label: 'startswith()', filterKey: 'startswith', kind: '文字列', desc: '指定文字で始まるか調べる', insert: 'startswith($0)' },
        { label: 'endswith()', filterKey: 'endswith', kind: '文字列', desc: '指定文字で終わるか調べる', insert: 'endswith($0)' },
        { label: 'find()', filterKey: 'find', kind: '文字列', desc: '文字が見つかる位置（番号）を調べる', insert: 'find($0)' },
        { label: 'count()', filterKey: 'count', kind: '文字列', desc: '指定文字が何回出るか数える', insert: 'count($0)' },
        { label: 'format()', filterKey: 'format', kind: '文字列', desc: '{} の部分に値を埋め込む', insert: 'format($0)' },
        { label: 'isdigit()', filterKey: 'isdigit', kind: '文字列', desc: '数字だけの文字か調べる', insert: 'isdigit()$0' }
    ],
    list: [
        { label: 'append(x)', filterKey: 'append', kind: 'リスト', desc: 'リストの最後に要素を1つ追加する', insert: 'append($0)' },
        { label: 'pop()', filterKey: 'pop', kind: 'リスト', desc: '最後（または指定番目）の要素を取り出して消す', insert: 'pop($0)' },
        { label: 'remove(x)', filterKey: 'remove', kind: 'リスト', desc: '指定した値と同じ最初の要素を消す', insert: 'remove($0)' },
        { label: 'insert(i, x)', filterKey: 'insert', kind: 'リスト', desc: '指定した位置に要素を差し込む', insert: 'insert($0)' },
        { label: 'extend(list)', filterKey: 'extend', kind: 'リスト', desc: '別のリストの中身をまとめて末尾へ追加する', insert: 'extend($0)' },
        { label: 'sort()', filterKey: 'sort', kind: 'リスト', desc: 'リスト自体を小さい順に並べ替える', insert: 'sort($0)' },
        { label: 'reverse()', filterKey: 'reverse', kind: 'リスト', desc: 'リストの並びを逆順にする', insert: 'reverse()$0' },
        { label: 'count(x)', filterKey: 'count', kind: 'リスト', desc: '指定した値が何個入っているか数える', insert: 'count($0)' },
        { label: 'index(x)', filterKey: 'index', kind: 'リスト', desc: '指定した値がある番号（位置）を調べる', insert: 'index($0)' },
        { label: 'copy()', filterKey: 'copy', kind: 'リスト', desc: 'リストのコピーを作る', insert: 'copy()$0' },
        { label: 'clear()', filterKey: 'clear', kind: 'リスト', desc: 'リストの中身をすべて空にする', insert: 'clear()$0' }
    ],
    dict: [
        { label: 'get(key, default)', filterKey: 'get', kind: '辞書', desc: 'キーに対応する値を安全に取り出す', insert: 'get($0)' },
        { label: 'keys()', filterKey: 'keys', kind: '辞書', desc: 'すべてのキー一覧を取り出す', insert: 'keys()$0' },
        { label: 'values()', filterKey: 'values', kind: '辞書', desc: 'すべての値一覧を取り出す', insert: 'values()$0' },
        { label: 'items()', filterKey: 'items', kind: '辞書', desc: 'キーと値のペア一覧を取り出す', insert: 'items()$0' },
        { label: 'update()', filterKey: 'update', kind: '辞書', desc: '別の辞書の内容を追加・上書きする', insert: 'update($0)' },
        { label: 'pop(key)', filterKey: 'pop', kind: '辞書', desc: '指定キーの項目を取り出して削除する', insert: 'pop($0)' },
        { label: 'clear()', filterKey: 'clear', kind: '辞書', desc: '辞書の中身をすべて空にする', insert: 'clear()$0' }
    ],
    random: [
        { label: 'choice(list)', filterKey: 'choice', kind: 'random', desc: 'リストからランダムに1つ選ぶ', insert: 'choice($0)' },
        { label: 'randint(a, b)', filterKey: 'randint', kind: 'random', desc: 'a〜b のあいだの整数をランダムに作る', insert: 'randint($0)' },
        { label: 'random()', filterKey: 'random', kind: 'random', desc: '0.0〜1.0 未満の小数をランダムに作る', insert: 'random()$0' },
        { label: 'shuffle(list)', filterKey: 'shuffle', kind: 'random', desc: 'リストの順番をランダムにシャッフルする', insert: 'shuffle($0)' },
        { label: 'sample(list, k)', filterKey: 'sample', kind: 'random', desc: '重複なしでランダムに k 個取り出す', insert: 'sample($0)' },
        { label: 'randrange(start, stop)', filterKey: 'randrange', kind: 'random', desc: 'range の範囲からランダムに整数を選ぶ', insert: 'randrange($0)' }
    ],
    math: [
        { label: 'sqrt(x)', filterKey: 'sqrt', kind: 'math', desc: '平方根（ルート）を計算する', insert: 'sqrt($0)' },
        { label: 'floor(x)', filterKey: 'floor', kind: 'math', desc: '小数点以下を切り捨てる', insert: 'floor($0)' },
        { label: 'ceil(x)', filterKey: 'ceil', kind: 'math', desc: '小数点以下を切り上げる', insert: 'ceil($0)' },
        { label: 'pi', filterKey: 'pi', kind: '定数', desc: '円周率（3.14159...）', insert: 'pi$0' },
        { label: 'pow(x, y)', filterKey: 'pow', kind: 'math', desc: 'x の y 乗を計算する', insert: 'pow($0)' },
        { label: 'gcd(a, b)', filterKey: 'gcd', kind: 'math', desc: '最大公約数を求める', insert: 'gcd($0)' }
    ],
    datetime: [
        { label: 'datetime.now()', filterKey: 'datetime', kind: 'datetime', desc: '現在の日付と時刻を取得する', insert: 'datetime.now()$0' },
        { label: 'date.today()', filterKey: 'date', kind: 'datetime', desc: '今日の日付を取得する', insert: 'date.today()$0' },
        { label: 'timedelta(days=1)', filterKey: 'timedelta', kind: 'datetime', desc: '日時の足し算・引き算用の時間差を作る', insert: 'timedelta($0)' }
    ],
    json: [
        { label: 'dumps(obj)', filterKey: 'dumps', kind: 'json', desc: 'Pythonデータを JSON 文字列に変換する', insert: 'dumps($0)' },
        { label: 'loads(text)', filterKey: 'loads', kind: 'json', desc: 'JSON 文字列を Pythonデータへ戻す', insert: 'loads($0)' }
    ],
    time: [
        { label: 'sleep(sec)', filterKey: 'sleep', kind: 'time', desc: '指定した秒数だけ一時停止する', insert: 'sleep($0)' },
        { label: 'time()', filterKey: 'time', kind: 'time', desc: '現在時刻のタイムスタンプ（秒）を取得する', insert: 'time()$0' }
    ]
};

// 型が特定できないドット補完時の汎用メソッド候補
const GENERIC_DOT_COMPLETIONS = [
    ...DOT_COMPLETIONS_BY_TYPE.list.slice(0, 6),
    ...DOT_COMPLETIONS_BY_TYPE.str.slice(0, 6),
    ...DOT_COMPLETIONS_BY_TYPE.dict.slice(0, 4)
];

// 補完ポップアップの内部状態
const autocompleteState = {
    isOpen: false,
    items: [],
    selectedIndex: 0,
    replaceStart: 0,
    replaceEnd: 0,
    mode: 'word' // 'word' | 'dot'
};

// インライン予測（薄いゴースト文字）の内部状態
const ghostSuggestionState = {
    active: false,
    item: null,
    replaceStart: 0,
    replaceEnd: 0,
    suffix: ''
};

/**
 * 設定画面で選択されているコード補完モード（'off' | 'ghost' | 'popup'）を返す
 */
function getAutocompleteMode() {
    const mode = (typeof editorPreferences !== 'undefined' && editorPreferences?.autocompleteMode)
        ? editorPreferences.autocompleteMode
        : 'off';
    return ['off', 'ghost', 'popup'].includes(mode) ? mode : 'off';
}

function clearGhostSuggestion() {
    ghostSuggestionState.active = false;
    ghostSuggestionState.item = null;
    ghostSuggestionState.suffix = '';
    const ghostLayer = document.getElementById('codeGhostLayer');
    if (ghostLayer) ghostLayer.innerHTML = '';
}

function hideAutocompletePopupOnly() {
    autocompleteState.isOpen = false;
    autocompleteState.items = [];
    autocompleteState.selectedIndex = 0;
    const popup = document.getElementById('editorAutocompletePopup');
    if (popup) popup.classList.add('hidden');
}

/**
 * 補完ポップアップまたはインライン予測が現在表示中か
 */
function isAutocompleteOpen() {
    return (autocompleteState.isOpen && autocompleteState.items.length > 0) || ghostSuggestionState.active;
}

/**
 * 補完ポップアップおよびインライン予測を両方閉じる
 */
function hideAutocomplete() {
    hideAutocompletePopupOnly();
    clearGhostSuggestion();
}

/**
 * コード内の import エイリアス（import random as r 等）を抽出する
 */
function parseImportAliases(code) {
    const map = {};
    const regex = /^\s*import\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+as\s+([a-zA-Z_][a-zA-Z0-9_]*))?/gm;
    let m;
    while ((m = regex.exec(code)) !== null) {
        const mod = m[1];
        const alias = m[2] || mod;
        map[alias] = mod;
    }
    return map;
}

/**
 * 編集中コードから変数の簡易型推論（str / list / dict / module）を行う
 */
function inferVariableType(code, varName) {
    const aliases = parseImportAliases(code);
    if (aliases[varName]) {
        return { kind: 'module', moduleName: aliases[varName] };
    }
    if (DOT_COMPLETIONS_BY_TYPE[varName]) {
        return { kind: 'module', moduleName: varName };
    }

    // 自由制作モードで同名プロジェクトファイル（例: rules.py）が存在すればモジュール扱い
    if (activeMode === 'free' && projectsData[currentProjectKey]?.files?.[`${varName}.py`] !== undefined) {
        return { kind: 'project_module', moduleName: varName };
    }

    // 代入文を下から順に探して直近の型を推定
    const lines = code.split('\n');
    const assignRegex = new RegExp(`^\\s*${varName}\\s*=\\s*(.+)$`);
    for (let i = lines.length - 1; i >= 0; i--) {
        const match = lines[i].match(assignRegex);
        if (!match) continue;
        const rhs = match[1].trim();
        if (/^(?:f|r|u|b)?(["'])/.test(rhs) || /^str\s*\(/.test(rhs) || /^input\s*\(/.test(rhs)) {
            return { kind: 'type', typeName: 'str' };
        }
        if (/^\[/.test(rhs) || /^list\s*\(/.test(rhs) || /\.split\s*\(/.test(rhs)) {
            return { kind: 'type', typeName: 'list' };
        }
        if (/^\{.*:/.test(rhs) || rhs === '{}' || /^dict\s*\(/.test(rhs)) {
            return { kind: 'type', typeName: 'dict' };
        }
    }
    return { kind: 'unknown' };
}

/**
 * 自由制作プロジェクト内の別ファイル（例: rules.py）から def 関数・変数を抽出する
 */
function extractProjectModuleMembers(moduleName) {
    if (activeMode !== 'free') return [];
    const proj = projectsData[currentProjectKey];
    const src = proj?.files?.[`${moduleName}.py`];
    if (!src) return [];

    const results = [];
    const seen = new Set();

    // def func(a, b): を抽出
    const defRegex = /^\s*def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)\s*:/gm;
    let m;
    while ((m = defRegex.exec(src)) !== null) {
        const fnName = m[1];
        const params = m[2].trim();
        if (seen.has(fnName)) continue;
        seen.add(fnName);
        results.push({
            label: `${fnName}(${params})`,
            filterKey: fnName,
            kind: `${moduleName}.py`,
            kindClass: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
            desc: `${moduleName}.py で定義された関数を呼び出す`,
            insert: params ? `${fnName}($0)` : `${fnName}()$0`,
            priority: 100
        });
    }

    // トップレベル変数定義を抽出
    const varRegex = /^([a-zA-Z_][a-zA-Z0-9_]*)\s*=/gm;
    while ((m = varRegex.exec(src)) !== null) {
        const vName = m[1];
        if (seen.has(vName)) continue;
        seen.add(vName);
        results.push({
            label: vName,
            filterKey: vName,
            kind: `${moduleName}.py`,
            kindClass: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
            desc: `${moduleName}.py で定義された変数`,
            insert: `${vName}$0`,
            priority: 90
        });
    }

    return results;
}

/**
 * 現在のコード内から定義済みの変数名・関数名を抽出して通常補完候補に加える
 */
function extractLocalSymbolCompletions(code, excludeWord) {
    const items = [];
    const seen = new Set(PYTHON_KEYWORD_COMPLETIONS.map(c => c.filterKey));

    // def 関数名(引数):
    const defRegex = /^\s*def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)/gm;
    let m;
    while ((m = defRegex.exec(code)) !== null) {
        const name = m[1];
        const params = m[2].trim();
        if (name === excludeWord || seen.has(name)) continue;
        seen.add(name);
        items.push({
            label: `${name}(${params})`,
            filterKey: name,
            kind: '自作関数',
            kindClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
            desc: 'このコード内で定義した関数',
            insert: params ? `${name}($0)` : `${name}()$0`,
            priority: 92
        });
    }

    // 変数代入・for ループ変数
    const varRegex = /(?:^\s*|\bfor\s+)([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:=|in\b)/gm;
    while ((m = varRegex.exec(code)) !== null) {
        const name = m[1];
        if (name === excludeWord || seen.has(name) || name.length < 2) continue;
        seen.add(name);
        items.push({
            label: name,
            filterKey: name,
            kind: '変数',
            kindClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
            desc: 'このコード内で使っている変数',
            insert: `${name}$0`,
            priority: 88
        });
    }

    // 自由制作モードならプロジェクト内他ファイル名も import 用候補へ追加
    if (activeMode === 'free' && projectsData[currentProjectKey]?.files) {
        Object.keys(projectsData[currentProjectKey].files).forEach(fname => {
            if (fname === currentFileKey || !fname.endsWith('.py')) return;
            const mod = fname.replace(/\.py$/, '');
            if (seen.has(mod)) return;
            seen.add(mod);
            items.push({
                label: mod,
                filterKey: mod,
                kind: 'プロジェクト',
                kindClass: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
                desc: `同じプロジェクト内の ${fname} モジュール`,
                insert: `${mod}$0`,
                priority: 91
            });
        });
    }

    return items;
}

/**
 * カーソル直前がコメント内（# 以降）かどうかを簡易判定する
 */
function isInsidePythonComment(lineBeforeCursor) {
    let inSingle = false;
    let inDouble = false;
    let escaped = false;
    for (let i = 0; i < lineBeforeCursor.length; i++) {
        const ch = lineBeforeCursor[i];
        if (escaped) {
            escaped = false;
            continue;
        }
        if (ch === '\\' && (inSingle || inDouble)) {
            escaped = true;
            continue;
        }
        if (ch === '\'' && !inDouble) inSingle = !inSingle;
        else if (ch === '"' && !inSingle) inDouble = !inDouble;
        else if (ch === '#' && !inSingle && !inDouble) return true;
    }
    return false;
}

/**
 * 文字列リテラル内（ただし閉じクォートの外は false）かどうかを判定する
 */
function isInsideStringLiteral(lineBeforeCursor) {
    let inSingle = false;
    let inDouble = false;
    let escaped = false;
    for (let i = 0; i < lineBeforeCursor.length; i++) {
        const ch = lineBeforeCursor[i];
        if (escaped) {
            escaped = false;
            continue;
        }
        if (ch === '\\' && (inSingle || inDouble)) {
            escaped = true;
            continue;
        }
        if (ch === '\'' && !inDouble) inSingle = !inSingle;
        else if (ch === '"' && !inSingle) inDouble = !inDouble;
    }
    return inSingle || inDouble;
}

/**
 * 現在のエディタ状態から補完候補を計算する
 */
function computeEditorCompletions(editor, forceOpen = false) {
    const pos = editor.selectionStart;
    if (pos !== editor.selectionEnd) return null;

    const code = editor.value;
    const beforeCursor = code.slice(0, pos);
    const lineStart = beforeCursor.lastIndexOf('\n') + 1;
    const lineBefore = beforeCursor.slice(lineStart);

    // コメント内・文字列リテラル内は自動ポップアップを抑止
    if (isInsidePythonComment(lineBefore) || isInsideStringLiteral(lineBefore)) {
        return null;
    }

    // 1. ドット(.)補完チェック: 例 `random.ch`, `text.`, `"abc".`, `[1,2].`
    const dotMatch = lineBefore.match(/(?:(["'][^"']*["'])|(\[[^\]]*\])|(\{[^}]*\})|([a-zA-Z_][a-zA-Z0-9_]*))\.([a-zA-Z0-9_]*)$/);
    if (dotMatch) {
        const strLit = dotMatch[1];
        const listLit = dotMatch[2];
        const dictLit = dotMatch[3];
        const ident = dotMatch[4];
        const memberPrefix = (dotMatch[5] || '').toLowerCase();

        let candidates = [];
        if (strLit) {
            candidates = DOT_COMPLETIONS_BY_TYPE.str;
        } else if (listLit) {
            candidates = DOT_COMPLETIONS_BY_TYPE.list;
        } else if (dictLit) {
            candidates = DOT_COMPLETIONS_BY_TYPE.dict;
        } else if (ident) {
            const inferred = inferVariableType(code, ident);
            if (inferred.kind === 'project_module') {
                candidates = extractProjectModuleMembers(inferred.moduleName);
            } else if (inferred.kind === 'module') {
                const projMembers = extractProjectModuleMembers(inferred.moduleName);
                candidates = projMembers.length > 0
                    ? projMembers
                    : (DOT_COMPLETIONS_BY_TYPE[inferred.moduleName] || GENERIC_DOT_COMPLETIONS);
            } else if (inferred.kind === 'type') {
                candidates = DOT_COMPLETIONS_BY_TYPE[inferred.typeName] || GENERIC_DOT_COMPLETIONS;
            } else {
                candidates = GENERIC_DOT_COMPLETIONS;
            }
        }

        const filtered = candidates
            .map(c => ({
                ...c,
                kindClass: c.kindClass || 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
            }))
            .filter(c => !memberPrefix || c.filterKey.toLowerCase().includes(memberPrefix))
            .sort((a, b) => {
                const aStarts = a.filterKey.toLowerCase().startsWith(memberPrefix) ? 1 : 0;
                const bStarts = b.filterKey.toLowerCase().startsWith(memberPrefix) ? 1 : 0;
                if (aStarts !== bStarts) return bStarts - aStarts;
                return (b.priority || 80) - (a.priority || 80);
            })
            .slice(0, 10);

        if (filtered.length === 0) return null;

        return {
            mode: 'dot',
            items: filtered,
            replaceStart: pos - (dotMatch[5] || '').length,
            replaceEnd: pos
        };
    }

    // 2. 通常の識別子・キーワード・スニペット補完
    const wordMatch = lineBefore.match(/([a-zA-Z_][a-zA-Z0-9_]*)$/);
    const prefix = wordMatch ? wordMatch[1] : '';
    if (!prefix && !forceOpen) return null;

    const prefixLower = prefix.toLowerCase();
    const localItems = extractLocalSymbolCompletions(code, prefix);
    const allItems = [...PYTHON_KEYWORD_COMPLETIONS, ...localItems];

    const filtered = allItems
        .filter(item => {
            if (!prefixLower) return true;
            const key = item.filterKey.toLowerCase();
            return key.startsWith(prefixLower) || (prefixLower.length >= 2 && key.includes(prefixLower));
        })
        .sort((a, b) => {
            const aKey = a.filterKey.toLowerCase();
            const bKey = b.filterKey.toLowerCase();
            const aExact = aKey === prefixLower ? 2 : (aKey.startsWith(prefixLower) ? 1 : 0);
            const bExact = bKey === prefixLower ? 2 : (bKey.startsWith(prefixLower) ? 1 : 0);
            if (aExact !== bExact) return bExact - aExact;
            return (b.priority || 50) - (a.priority || 50);
        })
        .slice(0, 10);

    if (filtered.length === 0) return null;

    return {
        mode: 'word',
        items: filtered,
        replaceStart: pos - prefix.length,
        replaceEnd: pos
    };
}

/**
 * textarea の現在キャレット座標（親コンテナ基準の top / left）をミラー要素で正確に計算する
 */
function getTextareaCaretCoordinates(editor, position) {
    const mirror = document.createElement('div');
    const style = getComputedStyle(editor);
    const props = [
        'boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
        'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
        'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing',
        'lineHeight', 'tabSize', 'whiteSpace', 'wordWrap', 'overflowWrap'
    ];

    mirror.style.position = 'absolute';
    mirror.style.visibility = 'hidden';
    mirror.style.pointerEvents = 'none';
    mirror.style.top = '0';
    mirror.style.left = '-9999px';
    props.forEach(p => { mirror.style[p] = style[p]; });
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.overflowWrap = 'break-word';

    mirror.textContent = editor.value.slice(0, position);
    const marker = document.createElement('span');
    marker.textContent = editor.value.slice(position, position + 1) || '\u200b';
    mirror.appendChild(marker);

    document.body.appendChild(mirror);
    const top = marker.offsetTop - editor.scrollTop;
    const left = marker.offsetLeft - editor.scrollLeft;
    const lineHeight = parseFloat(style.lineHeight) || 22;
    document.body.removeChild(mirror);

    return {
        top: top + lineHeight + 4,
        left: left + editor.offsetLeft,
        lineHeight
    };
}

/**
 * 補完ポップアップを描画・位置決めする
 */
function renderAutocompletePopup(editor) {
    const popup = document.getElementById('editorAutocompletePopup');
    const listEl = document.getElementById('editorAutocompleteList');
    if (!popup || !listEl) return;

    if (!isAutocompleteOpen()) {
        popup.classList.add('hidden');
        return;
    }

    listEl.innerHTML = autocompleteState.items.map((item, idx) => {
        const isSelected = idx === autocompleteState.selectedIndex;
        return `
            <button type="button"
                data-ac-index="${idx}"
                onmousedown="event.preventDefault(); applyAutocompleteItem(${idx})"
                onmouseenter="setAutocompleteSelectedIndex(${idx})"
                class="w-full text-left px-2 py-1 flex items-center justify-between gap-1.5 text-[11px] leading-tight transition-colors ${
                    isSelected
                        ? 'bg-brand-600 text-white'
                        : 'text-slate-200 hover:bg-slate-800'
                }">
                <div class="min-w-0 flex items-center gap-1.5">
                    <span class="px-1 py-0 rounded border text-[8px] font-bold shrink-0 ${
                        isSelected ? 'bg-white/20 text-white border-white/30' : item.kindClass
                    }">${escapeHtml(item.kind)}</span>
                    <span class="font-mono font-bold truncate">${escapeHtml(item.label)}</span>
                </div>
                <span class="text-[9px] truncate max-w-[120px] ${
                    isSelected ? 'text-brand-100' : 'text-slate-400'
                }">${escapeHtml(item.desc)}</span>
            </button>
        `;
    }).join('');

    popup.classList.remove('hidden');

    // キャレット位置のすぐ下にコンパクト配置（行番号の右にある editor-code-stage のオフセットも考慮）
    const container = editor.closest('.editor-container-inner') || editor.parentElement;
    const stageOffsetLeft = editor.parentElement ? editor.parentElement.offsetLeft : 0;
    const coords = getTextareaCaretCoordinates(editor, autocompleteState.replaceStart);
    const popupWidth = Math.min(285, (container?.clientWidth || 300) - 16);
    const popupHeight = popup.offsetHeight || 160;

    let left = coords.left + stageOffsetLeft;
    let top = coords.top;

    if (container) {
        if (left + popupWidth > container.clientWidth - 8) {
            left = Math.max(8, container.clientWidth - popupWidth - 8);
        }
        if (top + popupHeight > container.clientHeight - 6) {
            const aboveTop = coords.top - coords.lineHeight - popupHeight - 8;
            top = aboveTop >= 4 ? aboveTop : Math.max(4, container.clientHeight - popupHeight - 6);
        }
    }

    popup.style.left = `${Math.max(8, left)}px`;
    popup.style.top = `${Math.max(4, top)}px`;
    popup.style.width = `${popupWidth}px`;

    const activeEl = listEl.querySelector(`[data-ac-index="${autocompleteState.selectedIndex}"]`);
    if (activeEl) {
        activeEl.scrollIntoView({ block: 'nearest' });
    }
}

function setAutocompleteSelectedIndex(idx) {
    if (!isAutocompleteOpen()) return;
    autocompleteState.selectedIndex = idx;
    const editor = document.getElementById('codeEditor');
    if (editor) renderAutocompletePopup(editor);
}

/**
 * インライン予測（薄いゴースト文字）をカーソル直後に描画する
 */
function renderGhostSuggestion(editor, computed) {
    const ghostLayer = document.getElementById('codeGhostLayer');
    if (!ghostLayer || !editor || !computed || !computed.items?.length) {
        clearGhostSuggestion();
        return;
    }

    const pos = editor.selectionStart;
    if (pos !== editor.selectionEnd) {
        clearGhostSuggestion();
        return;
    }

    const code = editor.value;
    const nextNewline = code.indexOf('\n', pos);
    const restOfLine = nextNewline === -1 ? code.slice(pos) : code.slice(pos, nextNewline);
    // カーソル直後にすでに文字がある場合は重なり防止のため非表示
    if (restOfLine.trim().length > 0) {
        clearGhostSuggestion();
        return;
    }

    const typed = code.slice(computed.replaceStart, pos);
    if (!typed && computed.mode !== 'dot') {
        clearGhostSuggestion();
        return;
    }

    const lineStart = code.lastIndexOf('\n', computed.replaceStart - 1) + 1;
    const indentMatch = code.slice(lineStart, computed.replaceStart).match(/^[ \t]*/);
    const baseIndent = indentMatch ? indentMatch[0] : '';

    // 入力文字列で前方一致し、残りの予測文字がある最良候補を選ぶ
    let chosen = null;
    let suffixFull = '';
    for (const item of computed.items) {
        const plainInsert = String(item.insert || '').replace('$0', '').replace(/\n/g, `\n${baseIndent}`);
        if (typed === '') {
            if (plainInsert.length > 0) {
                chosen = item;
                suffixFull = plainInsert;
                break;
            }
        } else if (plainInsert.toLowerCase().startsWith(typed.toLowerCase()) && plainInsert.length > typed.length) {
            chosen = item;
            suffixFull = plainInsert.slice(typed.length);
            break;
        }
    }

    if (!chosen || !suffixFull) {
        clearGhostSuggestion();
        return;
    }

    // 次の行が既に存在する場合は複数行ゴーストが下の行に被らないよう1行目のみ薄く表示
    const hasNextLines = nextNewline !== -1 && code.slice(nextNewline + 1).trim().length > 0;
    const displaySuffix = hasNextLines ? suffixFull.split('\n')[0] : suffixFull;
    if (!displaySuffix) {
        clearGhostSuggestion();
        return;
    }

    ghostSuggestionState.active = true;
    ghostSuggestionState.item = chosen;
    ghostSuggestionState.replaceStart = computed.replaceStart;
    ghostSuggestionState.replaceEnd = computed.replaceEnd;
    ghostSuggestionState.suffix = displaySuffix;

    const beforeHtml = escapeHtml(code.slice(0, pos));
    const suffixHtml = `<span class="code-ghost-text">${escapeHtml(displaySuffix)}</span>`;
    ghostLayer.innerHTML = beforeHtml + suffixHtml + (displaySuffix.endsWith('\n') ? ' ' : '');
    if (typeof syncEditorScroll === 'function') syncEditorScroll();
}

/**
 * 表示中の薄い予測文字（ゴースト補完）を確定してエディタへ挿入する
 */
function applyGhostSuggestion(editor) {
    if (!ghostSuggestionState.active || !ghostSuggestionState.item || !editor) {
        clearGhostSuggestion();
        return;
    }
    autocompleteState.items = [ghostSuggestionState.item];
    autocompleteState.selectedIndex = 0;
    autocompleteState.replaceStart = ghostSuggestionState.replaceStart;
    autocompleteState.replaceEnd = ghostSuggestionState.replaceEnd;
    clearGhostSuggestion();
    applyAutocompleteItem(0);
}

/**
 * 補完候補を更新する（input イベント・Ctrl+Space から呼ばれる）
 * 設定のコード補完モード（off / ghost / popup）に応じて動作を切り替える
 */
function updateAutocompleteForEditor(editor, forceOpen = false) {
    if (!editor) return;
    const mode = getAutocompleteMode();
    if (mode === 'off') {
        hideAutocomplete();
        return;
    }

    const computed = computeEditorCompletions(editor, forceOpen);
    if (!computed) {
        hideAutocomplete();
        return;
    }

    if (mode === 'ghost') {
        hideAutocompletePopupOnly();
        renderGhostSuggestion(editor, computed);
        return;
    }

    // mode === 'popup'（候補一覧を完全表示）
    clearGhostSuggestion();
    autocompleteState.isOpen = true;
    autocompleteState.items = computed.items;
    autocompleteState.selectedIndex = 0;
    autocompleteState.replaceStart = computed.replaceStart;
    autocompleteState.replaceEnd = computed.replaceEnd;
    autocompleteState.mode = computed.mode;
    renderAutocompletePopup(editor);
}

/**
 * 選択中の補完候補をエディタへ挿入する（現在行インデント継承 & $0 へカーソル移動）
 */
function applyAutocompleteItem(index = autocompleteState.selectedIndex) {
    const editor = document.getElementById('codeEditor');
    const item = autocompleteState.items[index];
    if (!editor || !item) {
        hideAutocomplete();
        return;
    }

    const code = editor.value;
    const start = autocompleteState.replaceStart;
    const end = autocompleteState.replaceEnd;

    // 現在の行頭インデントを取得し、複数行スニペットの2行目以降にも引き継ぐ
    const lineStart = code.lastIndexOf('\n', start - 1) + 1;
    const indentMatch = code.slice(lineStart, start).match(/^[ \t]*/);
    const baseIndent = indentMatch ? indentMatch[0] : '';

    let rawInsert = item.insert.replace(/\n/g, `\n${baseIndent}`);
    let cursorOffset = rawInsert.indexOf('$0');
    if (cursorOffset === -1) {
        cursorOffset = rawInsert.length;
    } else {
        rawInsert = rawInsert.replace('$0', '');
    }

    editor.focus();
    if (typeof commitEditorHistorySnapshot === 'function') commitEditorHistorySnapshot(true);
    editor.setRangeText(rawInsert, start, end, 'end');
    const nextCursorPos = start + cursorOffset;
    editor.setSelectionRange(nextCursorPos, nextCursorPos);
    if (typeof commitEditorHistorySnapshot === 'function') commitEditorHistorySnapshot(true);

    hideAutocomplete();

    // 状態・行番号・自動保存・構文チェックを同期
    if (activeMode === 'task' && lastWorkedTaskId) {
        userTaskCodes[lastWorkedTaskId] = editor.value;
    } else if (activeMode === 'free' && projectsData[currentProjectKey] && currentFileKey) {
        projectsData[currentProjectKey].files[currentFileKey] = editor.value;
        if (typeof scheduleProjectFileSave === 'function') {
            scheduleProjectFileSave();
        }
    }
    updateLineNumbers();
    scheduleSyntaxCheck();
}

/**
 * エディタの keydown 時に補完操作（↑↓ / Tab / Enter / Esc / Ctrl+Space）を処理する
 * @returns {boolean} イベントを消費した場合 true
 */
function handleAutocompleteKeydown(e, editor) {
    const mode = getAutocompleteMode();
    if (mode === 'off') return false;

    // カスタムショートカット（既定: Ctrl+Space）でいつでも補完を手動表示
    const matchedAuto = typeof matchesShortcut === 'function'
        ? matchesShortcut('autocomplete', e)
        : (e.ctrlKey && e.code === 'Space');
    if (matchedAuto) {
        e.preventDefault();
        updateAutocompleteForEditor(editor, true);
        return true;
    }

    // 薄い予測文字（インラインゴースト）モードのキー操作
    if (mode === 'ghost') {
        if (!ghostSuggestionState.active) return false;
        if (e.key === 'Tab') {
            e.preventDefault();
            applyGhostSuggestion(editor);
            return true;
        }
        if (e.key === 'ArrowRight' && editor.selectionStart === editor.selectionEnd) {
            const nextNl = editor.value.indexOf('\n', editor.selectionStart);
            const atLineEnd = nextNl === -1
                ? editor.selectionStart === editor.value.length
                : editor.selectionStart === nextNl;
            if (atLineEnd) {
                e.preventDefault();
                applyGhostSuggestion(editor);
                return true;
            }
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            clearGhostSuggestion();
            return true;
        }
        if (['ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter'].includes(e.key)) {
            clearGhostSuggestion();
        }
        return false;
    }

    // 候補一覧ポップアップモードのキー操作
    if (!(autocompleteState.isOpen && autocompleteState.items.length > 0)) return false;

    if (e.key === 'ArrowDown') {
        e.preventDefault();
        autocompleteState.selectedIndex = (autocompleteState.selectedIndex + 1) % autocompleteState.items.length;
        renderAutocompletePopup(editor);
        return true;
    }
    if (e.key === 'ArrowUp') {
        e.preventDefault();
        autocompleteState.selectedIndex =
            (autocompleteState.selectedIndex - 1 + autocompleteState.items.length) % autocompleteState.items.length;
        renderAutocompletePopup(editor);
        return true;
    }
    if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        applyAutocompleteItem(autocompleteState.selectedIndex);
        return true;
    }
    if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        hideAutocomplete();
        return true;
    }

    return false;
}
