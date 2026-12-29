// ===================================================================
// 課題データ・多言語構文辞書・自由制作初期データ・ツアー定義
// ===================================================================

const tasks = [
    {
        id: 1,
        taskId: 'task_python_001',
        category: 'output',
        difficulty: 'easy',
        diffLabel: '初級',
        title: '課題01: helloを出力',
        desc: 'print関数を使って画面に文字列を出力する最初の一歩です。',
        time: '3分',
        expected: 'hello',
        code: `print("hello")\n`,
        relatedDictIds: ['print'],
        requirements: [
            { reqId: 'req_1', description: 'print() 関数で出力していること', points: 25, checkType: 'contains_call', tokens: ['print'] },
            { reqId: 'req_2', description: '文字列 hello を出力する記述があること', points: 25, checkType: 'contains_any', tokens: ['hello'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: 'hello', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 2,
        taskId: 'task_python_002',
        category: 'output',
        difficulty: 'easy',
        diffLabel: '初級',
        title: '課題02: 複数行のメッセージ',
        desc: '複数のprint文を使って複数行の文章を画面に表示させましょう。',
        time: '3分',
        expected: '1行目\n2行目',
        code: `print("1行目")\nprint("2行目")\n`,
        relatedDictIds: ['print'],
        requirements: [
            { reqId: 'req_1', description: 'print() 関数を2回以上呼び出していること', points: 30, checkType: 'min_call_count', tokens: ['print', '2'] },
            { reqId: 'req_2', description: '「1行目」と「2行目」の文言を含んでいること', points: 20, checkType: 'contains_all', tokens: ['1行目', '2行目'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '1行目\n2行目', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 3,
        taskId: 'task_python_003',
        category: 'calc',
        difficulty: 'easy',
        diffLabel: '初級',
        title: '課題03: 年齢の表示',
        desc: '変数 age に 10 を代入し、「年齢は 10歳です」と出力します。',
        time: '5分',
        expected: '年齢は 10歳です',
        code: `# 年齢(10歳)を表示するプログラム\nage = 10\nprint("年齢は " + str(age) + "歳です")\n`,
        relatedDictIds: ['print', 'str'],
        requirements: [
            { reqId: 'req_1', description: '変数 age を定義・使用していること', points: 20, checkType: 'contains_identifier', tokens: ['age'] },
            { reqId: 'req_2', description: 'print() 関数で出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] },
            { reqId: 'req_3', description: 'str() または f文字列 で数値を文字とつないでいること', points: 15, checkType: 'contains_any', tokens: ['str(', 'f"', "f'"] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '年齢は 10歳です', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 4,
        taskId: 'task_python_004',
        category: 'calc',
        difficulty: 'medium',
        diffLabel: '中級',
        title: '課題04: 割り勘計算ツール',
        desc: '変数 total(1500) と people(3) を使い、1人あたりの金額「1人あたり: 500円」を計算して出力します。',
        time: '8分',
        expected: '1人あたり: 500円',
        code: `total = 1500\npeople = 3\nprint("1人あたり: " + str(total // people) + "円")\n`,
        relatedDictIds: ['print', 'int'],
        requirements: [
            { reqId: 'req_1', description: '変数 total と people を使っていること', points: 20, checkType: 'contains_identifier', tokens: ['total', 'people'] },
            { reqId: 'req_2', description: '割り算（// または /）で計算していること', points: 15, checkType: 'contains_any', tokens: ['//', '/'] },
            { reqId: 'req_3', description: 'print() 関数で出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '1人あたり: 500円', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 5,
        taskId: 'task_python_005',
        category: 'branch',
        difficulty: 'medium',
        diffLabel: '中級',
        title: '課題05: 偶数・奇数の判定',
        desc: '変数 num(10) について if文と余り演算子(%) を使い、「偶数です」または「奇数です」と判定して出力します。',
        time: '8分',
        expected: '偶数です',
        code: `num = 10\nif num % 2 == 0:\n    print("偶数です")\nelse:\n    print("奇数です")\n`,
        relatedDictIds: ['print', 'if'],
        requirements: [
            { reqId: 'req_1', description: 'if と else で条件分岐していること', points: 20, checkType: 'contains_keyword', tokens: ['if', 'else'] },
            { reqId: 'req_2', description: '余り演算子（%）を使っていること', points: 15, checkType: 'contains_any', tokens: ['%'] },
            { reqId: 'req_3', description: 'print() 関数で結果を表示していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '偶数です', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 6,
        taskId: 'task_python_006',
        category: 'branch',
        difficulty: 'hard',
        diffLabel: '上級',
        title: '課題06: 成績ランク判定',
        desc: '変数 score(85) の得点に応じて if / elif / else で「評価: A」「評価: B」「評価: C」に3分岐させます。',
        time: '12分',
        expected: '評価: A',
        code: `score = 85\nif score >= 80:\n    print("評価: A")\nelif score >= 60:\n    print("評価: B")\nelse:\n    print("評価: C")\n`,
        relatedDictIds: ['print', 'if'],
        requirements: [
            { reqId: 'req_1', description: '変数 score を定義・使用していること', points: 15, checkType: 'contains_identifier', tokens: ['score'] },
            { reqId: 'req_2', description: 'if / elif / else の3分岐を使っていること', points: 20, checkType: 'contains_keyword', tokens: ['if', 'elif', 'else'] },
            { reqId: 'req_3', description: 'print() 関数で評価を出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '評価: A', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 7,
        taskId: 'task_python_007',
        category: 'loop',
        difficulty: 'medium',
        diffLabel: '中級',
        title: '課題07: 1〜5のループ出力',
        desc: 'for文とrange関数を使って1から5までの数値を順に出力します。',
        time: '10分',
        expected: '1\n2\n3\n4\n5',
        code: `for i in range(1, 6):\n    print(i)\n`,
        relatedDictIds: ['print', 'for'],
        requirements: [
            { reqId: 'req_1', description: 'for ... in の繰り返し構文を使っていること', points: 20, checkType: 'contains_keyword', tokens: ['for', 'in'] },
            { reqId: 'req_2', description: 'range() 関数を使っていること', points: 15, checkType: 'contains_call', tokens: ['range'] },
            { reqId: 'req_3', description: 'print() 関数で数値を出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '1\n2\n3\n4\n5', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 8,
        taskId: 'task_python_008',
        category: 'loop',
        difficulty: 'hard',
        diffLabel: '上級',
        title: '課題08: リストの合計値計算',
        desc: 'リスト numbers([10, 20, 30]) 内の数値をループで変数 total に足し合わせ、「合計: 60」を出力します。',
        time: '15分',
        expected: '合計: 60',
        code: `numbers = [10, 20, 30]\ntotal = 0\nfor n in numbers:\n    total += n\nprint("合計: " + str(total))\n`,
        relatedDictIds: ['print', 'for'],
        requirements: [
            { reqId: 'req_1', description: '変数 numbers と total を使っていること', points: 15, checkType: 'contains_identifier', tokens: ['numbers', 'total'] },
            { reqId: 'req_2', description: 'for ... in のループで繰り返し計算していること', points: 20, checkType: 'contains_keyword', tokens: ['for', 'in'] },
            { reqId: 'req_3', description: 'print() 関数で合計値を出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '合計: 60', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 9,
        taskId: 'task_python_009',
        category: 'output',
        difficulty: 'easy',
        diffLabel: '初級',
        title: '課題09: 名前を入力してあいさつ',
        desc: 'input() 関数で名前を受け取り、「こんにちは、〇〇さん」と画面に表示しましょう（採点時は自動で「たろう」が入力されます）。',
        time: '5分',
        stdin: 'たろう',
        expected: 'こんにちは、たろうさん',
        code: `name = input()\nprint("こんにちは、" + name + "さん")\n`,
        relatedDictIds: ['input', 'print'],
        requirements: [
            { reqId: 'req_1', description: 'input() 関数で文字を受け取っていること', points: 25, checkType: 'contains_call', tokens: ['input'] },
            { reqId: 'req_2', description: 'print() 関数であいさつを出力していること', points: 25, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: 'たろう', expectedOutput: 'こんにちは、たろうさん', points: 15, isHidden: false },
            { caseId: 'tc_2', input: 'はなこ', expectedOutput: 'こんにちは、はなこさん', points: 15, isHidden: true }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 10,
        taskId: 'task_python_010',
        category: 'calc',
        difficulty: 'medium',
        diffLabel: '中級',
        title: '課題10: 入力値の2倍計算',
        desc: 'input() で受け取った数字を int() で整数に変換し、2倍にした結果を出力しましょう（採点時は自動で「7」などが入力されます）。',
        time: '8分',
        stdin: '7',
        expected: '14',
        code: `num = int(input())\nprint(num * 2)\n`,
        relatedDictIds: ['input', 'int', 'print'],
        requirements: [
            { reqId: 'req_1', description: 'input() 関数で値を受け取っていること', points: 20, checkType: 'contains_call', tokens: ['input'] },
            { reqId: 'req_2', description: 'int() 関数で整数に変換していること', points: 15, checkType: 'contains_call', tokens: ['int'] },
            { reqId: 'req_3', description: 'print() 関数で計算結果を出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '7', expectedOutput: '14', points: 15, isHidden: false },
            { caseId: 'tc_2', input: '25', expectedOutput: '50', points: 15, isHidden: true }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 11,
        taskId: 'task_python_011',
        category: 'output',
        difficulty: 'easy',
        diffLabel: '初級',
        title: '課題11: 文字数のカウント',
        desc: '変数 word に "python" を入れ、len() 関数を使って文字数「6」を出力します。',
        time: '5分',
        expected: '6',
        code: `word = "python"\nprint(len(word))\n`,
        relatedDictIds: ['len', 'print'],
        requirements: [
            { reqId: 'req_1', description: '変数 word を定義・使用していること', points: 15, checkType: 'contains_identifier', tokens: ['word'] },
            { reqId: 'req_2', description: 'len() 関数で文字数を数えていること', points: 20, checkType: 'contains_call', tokens: ['len'] },
            { reqId: 'req_3', description: 'print() 関数で結果を出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '6', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 12,
        taskId: 'task_python_012',
        category: 'calc',
        difficulty: 'easy',
        diffLabel: '初級',
        title: '課題12: 3教科の平均点',
        desc: '変数 a(80), b(90), c(70) の平均を整数で計算し、「平均: 80」と出力します。',
        time: '6分',
        expected: '平均: 80',
        code: `a = 80\nb = 90\nc = 70\navg = (a + b + c) // 3\nprint("平均: " + str(avg))\n`,
        relatedDictIds: ['print', 'str', 'int'],
        requirements: [
            { reqId: 'req_1', description: '変数 a, b, c を定義・使用していること', points: 20, checkType: 'contains_identifier', tokens: ['a', 'b', 'c'] },
            { reqId: 'req_2', description: '割り算（// または /）で平均を計算していること', points: 15, checkType: 'contains_any', tokens: ['//', '/'] },
            { reqId: 'req_3', description: 'print() 関数で平均を出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '平均: 80', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 13,
        taskId: 'task_python_013',
        category: 'branch',
        difficulty: 'medium',
        diffLabel: '中級',
        title: '課題13: 入場料の区分判定',
        desc: '変数 age(12) に応じて if / elif / else で「小学生以下: 500円」（12以下）、「中高生: 800円」（18以下）、「大人: 1200円」に分けます。',
        time: '10分',
        expected: '小学生以下: 500円',
        code: `age = 12\nif age <= 12:\n    print("小学生以下: 500円")\nelif age <= 18:\n    print("中高生: 800円")\nelse:\n    print("大人: 1200円")\n`,
        relatedDictIds: ['if', 'print'],
        requirements: [
            { reqId: 'req_1', description: '変数 age を定義・使用していること', points: 15, checkType: 'contains_identifier', tokens: ['age'] },
            { reqId: 'req_2', description: 'if / elif / else で3分岐していること', points: 20, checkType: 'contains_keyword', tokens: ['if', 'elif', 'else'] },
            { reqId: 'req_3', description: 'print() 関数で料金を出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '小学生以下: 500円', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 14,
        taskId: 'task_python_014',
        category: 'loop',
        difficulty: 'medium',
        diffLabel: '中級',
        title: '課題14: while文カウントダウン',
        desc: 'while文を使って 3、2、1 とカウントダウンし、最後に「スタート！」と出力します。',
        time: '10分',
        expected: '3\n2\n1\nスタート！',
        code: `count = 3\nwhile count > 0:\n    print(count)\n    count -= 1\nprint("スタート！")\n`,
        relatedDictIds: ['while', 'print'],
        requirements: [
            { reqId: 'req_1', description: 'while文を使って繰り返していること', points: 25, checkType: 'contains_keyword', tokens: ['while'] },
            { reqId: 'req_2', description: '「スタート！」を出力する記述があること', points: 10, checkType: 'contains_any', tokens: ['スタート！'] },
            { reqId: 'req_3', description: 'print() 関数で出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '3\n2\n1\nスタート！', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 15,
        taskId: 'task_python_015',
        category: 'loop',
        difficulty: 'medium',
        diffLabel: '中級',
        title: '課題15: リストの最大値',
        desc: 'リスト scores([45, 82, 67, 91, 73]) の中から一番大きい値を調べ、「最大値: 91」と出力します。',
        time: '10分',
        expected: '最大値: 91',
        code: `scores = [45, 82, 67, 91, 73]\nmax_score = scores[0]\nfor s in scores:\n    if s > max_score:\n        max_score = s\nprint("最大値: " + str(max_score))\n`,
        relatedDictIds: ['list', 'for', 'if'],
        requirements: [
            { reqId: 'req_1', description: '変数 scores を定義・使用していること', points: 15, checkType: 'contains_identifier', tokens: ['scores'] },
            { reqId: 'req_2', description: 'for文 または max() で最大値を求めていること', points: 20, checkType: 'contains_any', tokens: ['for ', 'max('] },
            { reqId: 'req_3', description: 'print() 関数で結果を出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '最大値: 91', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 16,
        taskId: 'task_python_016',
        category: 'loop',
        difficulty: 'medium',
        diffLabel: '中級',
        title: '課題16: リストへ要素を追加',
        desc: 'リスト fruits(["りんご", "みかん"]) に append() で "ぶどう" を追加し、「個数: 3」と最後の要素「ぶどう」を2行で出力します。',
        time: '8分',
        expected: '個数: 3\nぶどう',
        code: `fruits = ["りんご", "みかん"]\nfruits.append("ぶどう")\nprint("個数: " + str(len(fruits)))\nprint(fruits[-1])\n`,
        relatedDictIds: ['list', 'len', 'print'],
        requirements: [
            { reqId: 'req_1', description: '変数 fruits を定義・使用していること', points: 15, checkType: 'contains_identifier', tokens: ['fruits'] },
            { reqId: 'req_2', description: 'append() で要素を追加していること', points: 20, checkType: 'contains_any', tokens: ['.append('] },
            { reqId: 'req_3', description: 'len() と print() を使っていること', points: 15, checkType: 'contains_call', tokens: ['len', 'print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '個数: 3\nぶどう', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 17,
        taskId: 'task_python_017',
        category: 'calc',
        difficulty: 'medium',
        diffLabel: '中級',
        title: '課題17: あいさつ関数の定義',
        desc: 'def で関数 greet(name) を定義し、greet("さくら") を呼び出して「こんにちは、さくらさん！」と出力します。',
        time: '10分',
        expected: 'こんにちは、さくらさん！',
        code: `def greet(name):\n    print("こんにちは、" + name + "さん！")\n\ngreet("さくら")\n`,
        relatedDictIds: ['def', 'print'],
        requirements: [
            { reqId: 'req_1', description: 'def で関数を定義していること', points: 20, checkType: 'contains_keyword', tokens: ['def'] },
            { reqId: 'req_2', description: 'greet 関数を呼び出していること', points: 15, checkType: 'contains_call', tokens: ['greet'] },
            { reqId: 'req_3', description: 'print() 関数で出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: 'こんにちは、さくらさん！', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 18,
        taskId: 'task_python_018',
        category: 'calc',
        difficulty: 'hard',
        diffLabel: '上級',
        title: '課題18: 合計を返す関数',
        desc: 'def で関数 calc_total(price, count) を定義して return で合計を返し、calc_total(250, 4) を使って「合計: 1000円」と出力します。',
        time: '12分',
        expected: '合計: 1000円',
        code: `def calc_total(price, count):\n    return price * count\n\ntotal = calc_total(250, 4)\nprint("合計: " + str(total) + "円")\n`,
        relatedDictIds: ['def', 'str', 'print'],
        requirements: [
            { reqId: 'req_1', description: 'def と return を使って関数を作っていること', points: 25, checkType: 'contains_keyword', tokens: ['def', 'return'] },
            { reqId: 'req_2', description: 'calc_total 関数を呼び出していること', points: 15, checkType: 'contains_call', tokens: ['calc_total'] },
            { reqId: 'req_3', description: 'print() 関数で合計金額を出力していること', points: 10, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '合計: 1000円', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 19,
        taskId: 'task_python_019',
        category: 'loop',
        difficulty: 'hard',
        diffLabel: '上級',
        title: '課題19: 偶数だけの合計',
        desc: 'for文とif文を使い、1から10までのうち偶数だけを足し合わせて「偶数の合計: 30」と出力します。',
        time: '12分',
        expected: '偶数の合計: 30',
        code: `total = 0\nfor i in range(1, 11):\n    if i % 2 == 0:\n        total += i\nprint("偶数の合計: " + str(total))\n`,
        relatedDictIds: ['for', 'if', 'print'],
        requirements: [
            { reqId: 'req_1', description: 'for と if を使っていること', points: 20, checkType: 'contains_keyword', tokens: ['for', 'if'] },
            { reqId: 'req_2', description: '余り演算子（%）で偶数を判定していること', points: 15, checkType: 'contains_any', tokens: ['%'] },
            { reqId: 'req_3', description: 'print() 関数で合計を出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: '偶数の合計: 30', points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    },
    {
        id: 20,
        taskId: 'task_python_020',
        category: 'branch',
        difficulty: 'hard',
        diffLabel: '上級',
        title: '課題20: 価格表から金額を検索',
        desc: '辞書 prices({"りんご": 120, "バナナ": 100, "メロン": 500}) と input() を使い、「〇〇は △△円です」と出力します（採点時は「りんご」等が入力されます）。',
        time: '15分',
        stdin: 'りんご',
        expected: 'りんごは 120円です',
        code: `prices = {"りんご": 120, "バナナ": 100, "メロン": 500}\nitem = input()\nprint(item + "は " + str(prices[item]) + "円です")\n`,
        relatedDictIds: ['dict', 'input', 'print'],
        requirements: [
            { reqId: 'req_1', description: '辞書 prices を定義・使用していること', points: 20, checkType: 'contains_identifier', tokens: ['prices'] },
            { reqId: 'req_2', description: 'input() 関数で商品名を受け取っていること', points: 15, checkType: 'contains_call', tokens: ['input'] },
            { reqId: 'req_3', description: 'print() 関数で価格を出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] }
        ],
        testCases: [
            { caseId: 'tc_1', input: 'りんご', expectedOutput: 'りんごは 120円です', points: 15, isHidden: false },
            { caseId: 'tc_2', input: 'メロン', expectedOutput: 'メロンは 500円です', points: 15, isHidden: true }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    }
];

const dictionaryData = [
    {
        id: 'print',
        category: 'io',
        summary: '画面に文字や計算結果を出す',
        desc: 'カッコの中に入れた文字列や数値、計算結果を画面（コンソール）に出力します。',
        langs: {
            python: { name: 'print() 関数', kana: 'プリント', syntax: 'print("表示したい文字")', example: 'print("こんにちは")\n# 出力: こんにちは', snippet: 'print("こんにちは")', note: '末尾に自動で改行がつきます。セミコロンは不要です。' },
            java: { name: 'System.out.println()', kana: 'システム・アウト・プリントライン', syntax: 'System.out.println("表示したい文字");', example: 'System.out.println("こんにちは");\n// 出力: こんにちは', snippet: 'System.out.println("こんにちは");', note: 'クラスと main メソッド内に記述し、文末にセミコロン(;)が必要です。' },
            javascript: { name: 'console.log()', kana: 'コンソール・ログ', syntax: 'console.log("表示したい文字");', example: 'console.log("こんにちは");\n// 出力: こんにちは', snippet: 'console.log("こんにちは");', note: 'ブラウザやNode.jsでコンソールに出力します。末尾にセミコロン(;)が標準です。' },
            c: { name: 'printf() 関数', kana: 'プリント・エフ', syntax: 'printf("フォーマット文字列\\n", 値);', example: '#include <stdio.h>\nprintf("こんにちは\\n");', snippet: 'printf("こんにちは\\n");', note: '#include <stdio.h> が必須。改行には \\n が必要です。' }
        },
        relatedTaskIds: [1, 2],
        isFavorite: true
    },
    {
        id: 'input',
        category: 'io',
        summary: 'キーボードから文字を受け取る',
        desc: 'ユーザーがキーボードで打ち込んだテキストを受け取って変数に保存します。',
        langs: {
            python: { name: 'input() 関数', kana: 'インプット', syntax: 'name = input("お名前は？")', example: 'age = input("年齢を入力してください: ")\nprint(age + "歳ですね")', snippet: 'name = input("お名前は？: ")', note: '入力された値は常に「文字列(str)」型になります。' },
            java: { name: 'Scanner.nextLine()', kana: 'スキャナー・ネクストライン', syntax: 'Scanner sc = new Scanner(System.in);\nString name = sc.nextLine();', example: 'Scanner sc = new Scanner(System.in);\nString age = sc.nextLine();\nSystem.out.println(age + "歳ですね");', snippet: 'Scanner sc = new Scanner(System.in);\nString name = sc.nextLine();', note: 'import java.util.Scanner; が必要です。' },
            javascript: { name: 'prompt()', kana: 'プロンプト', syntax: 'let name = prompt("お名前は？");', example: 'let age = prompt("年齢を入力してください:");\nconsole.log(age + "歳ですね");', snippet: 'let name = prompt("お名前は？:");', note: 'ブラウザでは prompt() ダイアログで入力できます。' },
            c: { name: 'scanf() 関数', kana: 'スキャン・エフ', syntax: 'scanf("%d", &変数名);', example: 'int age;\nscanf("%d", &age);', snippet: 'scanf("%d", &age);', note: '変数のアドレス（&変数名）を指定します。' }
        },
        relatedTaskIds: [9, 10],
        isFavorite: false
    },
    {
        id: 'str',
        category: 'types',
        summary: '数値を文字列に変換する',
        desc: '数値を文字列データに変換して文字同士をつなげられるようにします。',
        langs: {
            python: { name: 'str() 関数', kana: 'ストリング', syntax: 'str(数値データ)', example: 'age = 10\nprint("年齢は " + str(age) + "歳")', snippet: 'str(10)', note: 'Pythonは文字と数値を自動で連結できないため str() が必要です。' },
            java: { name: 'String.valueOf()', kana: 'ストリング・バリューオブ', syntax: 'String.valueOf(数値)', example: 'int age = 10;\nString s = String.valueOf(age);\nSystem.out.println("年齢は " + s + "歳");', snippet: 'String.valueOf(10)', note: 'Javaでは文字列との + 連結時に自動で文字列変換もされます。' },
            javascript: { name: 'String() / .toString()', kana: 'ストリング', syntax: 'String(数値)', example: 'let age = 10;\nconsole.log("年齢は " + String(age) + "歳");', snippet: 'String(10)', note: 'JSは暗黙の型変換があるため "年齢は " + age でも動作します。' },
            c: { name: 'sprintf() 関数', kana: 'エス・プリント・エフ', syntax: 'sprintf(char配列, "%d", 数値);', example: 'char buf[16];\nsprintf(buf, "%d", 10);', snippet: 'sprintf(buf, "%d", 10);', note: '文字配列（バッファ）を用意して数値を書き込みます。' }
        },
        relatedTaskIds: [3, 4],
        isFavorite: true
    },
    {
        id: 'int',
        category: 'types',
        summary: '文字列を整数に変換する',
        desc: '文字列の数字を、計算ができる整数の数値データに変換します。',
        langs: {
            python: { name: 'int() 関数', kana: 'イント', syntax: 'int("100")', example: 'num = int("50") + 10\nprint(num) # 出力: 60', snippet: 'int("100")', note: '小数を整数に丸める（切り捨て）際にも使います。' },
            java: { name: 'Integer.parseInt()', kana: 'インテジャー・パースイント', syntax: 'Integer.parseInt("100")', example: 'int num = Integer.parseInt("50") + 10;\nSystem.out.println(num); // 60', snippet: 'Integer.parseInt("100")', note: '数字以外の文字を渡すと NumberFormatException が発生します。' },
            javascript: { name: 'parseInt() / Number()', kana: 'パース・イント', syntax: 'parseInt("100", 10)', example: 'let num = parseInt("50", 10) + 10;\nconsole.log(num); // 60', snippet: 'parseInt("100", 10)', note: '第2引数に基数（10進数なら10）を指定するのが安全です。' },
            c: { name: 'atoi() 関数', kana: 'エー・トゥー・アイ', syntax: 'atoi("100")', example: '#include <stdlib.h>\nint num = atoi("50") + 10;', snippet: 'atoi("100")', note: '<stdlib.h> が必要です。' }
        },
        relatedTaskIds: [4],
        isFavorite: false
    },
    {
        id: 'if',
        category: 'syntax',
        summary: '条件によって動きを分岐させる',
        desc: '「もし〜なら」という条件判定を行います。',
        langs: {
            python: { name: 'if / elif / else', kana: 'イフ / エルイフ / エルス', syntax: 'if 条件式:\n    処理\nelif 別の条件:\n    処理\nelse:\n    処理', example: 'score = 80\nif score >= 70:\n    print("合格！")\nelse:\n    print("もう一息！")', snippet: 'if score >= 70:\n    print("合格！")\nelse:\n    print("もう一息！")', note: 'カッコは任意。末尾コロン(:)とインデントで表現します。' },
            java: { name: 'if / else if / else', kana: 'イフ / エルス・イフ', syntax: 'if (条件式) {\n    処理;\n} else {\n    処理;\n}', example: 'int score = 80;\nif (score >= 70) {\n    System.out.println("合格！");\n} else {\n    System.out.println("もう一息！");\n}', snippet: 'if (score >= 70) {\n    System.out.println("合格！");\n}', note: '条件式は必ず boolean 型（true / false）にし、() と {} で囲みます。' },
            javascript: { name: 'if / else if / else', kana: 'イフ / エルス・イフ', syntax: 'if (条件式) {\n    処理;\n} else {\n    処理;\n}', example: 'let score = 80;\nif (score >= 70) {\n    console.log("合格！");\n} else {\n    console.log("もう一息！");\n}', snippet: 'if (score >= 70) {\n    console.log("合格！");\n}', note: '条件式を丸括弧 () で囲み、処理を波括弧 {} で囲みます。' },
            c: { name: 'if / else if / else', kana: 'イフ / エルス・イフ', syntax: 'if (条件式) {\n    処理;\n} else {\n    処理;\n}', example: 'int score = 80;\nif (score >= 70) {\n    printf("合格！\\n");\n}', snippet: 'if (score >= 70) {\n    printf("合格！\\n");\n}', note: '型宣言（int score;）と各行末のセミコロンが必須です。' }
        },
        relatedTaskIds: [5, 6],
        isFavorite: true
    },
    {
        id: 'for',
        category: 'syntax',
        summary: '決められた回数だけ繰り返す',
        desc: '指定した回数分だけ同じ処理を連続して実行します。',
        langs: {
            python: { name: 'for文 / range()', kana: 'フォー / レンジ', syntax: 'for i in range(回数):\n    繰り返す処理', example: 'for i in range(3):\n    print("こんにちは")', snippet: 'for i in range(3):\n    print("こんにちは")', note: 'range(3) は 0, 1, 2 の3回繰り返します。' },
            java: { name: 'for (初期化; 条件; 加算)', kana: 'フォー文', syntax: 'for (int i = 0; i < 回数; i++) {\n    処理;\n}', example: 'for (int i = 0; i < 3; i++) {\n    System.out.println("こんにちは");\n}', snippet: 'for (int i = 0; i < 3; i++) {\n    System.out.println("こんにちは");\n}', note: 'カウンター変数に型宣言（int i = 0）が必要です。' },
            javascript: { name: 'for (初期化; 条件; 加算)', kana: 'フォー文', syntax: 'for (let i = 0; i < 回数; i++) {\n    処理;\n}', example: 'for (let i = 0; i < 3; i++) {\n    console.log("こんにちは");\n}', snippet: 'for (let i = 0; i < 3; i++) {\n    console.log("こんにちは");\n}', note: 'カウンター変数 i の初期化、終了条件、増分を1行で定義します。' },
            c: { name: 'for (初期化; 条件; 加算)', kana: 'フォー文', syntax: 'for (int i = 0; i < 回数; i++) {\n    処理;\n}', example: 'for (int i = 0; i < 3; i++) {\n    printf("こんにちは\\n");\n}', snippet: 'for (int i = 0; i < 3; i++) {\n    printf("こんにちは\\n");\n}', note: 'C99規格以降ならループ内で int i = 0 と宣言可能です。' }
        },
        relatedTaskIds: [7, 8, 19],
        isFavorite: false
    },
    {
        id: 'while',
        category: 'syntax',
        summary: '条件を満たす間ずっと繰り返す',
        desc: '条件式が成り立つ（True の）あいだ、中の処理を何度も繰り返し実行します。',
        langs: {
            python: { name: 'while 文', kana: 'ホワイル', syntax: 'while 条件式:\n    繰り返す処理', example: 'n = 3\nwhile n > 0:\n    print(n)\n    n -= 1', snippet: 'count = 3\nwhile count > 0:\n    print(count)\n    count -= 1', note: '条件がずっと True のままだと無限ループになるので、変数の更新を忘れないようにしましょう。' },
            java: { name: 'while (条件式)', kana: 'ホワイル文', syntax: 'while (条件式) {\n    処理;\n}', example: 'int n = 3;\nwhile (n > 0) {\n    System.out.println(n);\n    n--;\n}', snippet: 'int n = 3;\nwhile (n > 0) {\n    System.out.println(n);\n    n--;\n}', note: '条件式は丸括弧 () で囲み、ブロックは {} で囲みます。' },
            javascript: { name: 'while (条件式)', kana: 'ホワイル文', syntax: 'while (条件式) {\n    処理;\n}', example: 'let n = 3;\nwhile (n > 0) {\n    console.log(n);\n    n--;\n}', snippet: 'let n = 3;\nwhile (n > 0) {\n    console.log(n);\n    n--;\n}', note: '途中で終了したいときは break; を使えます。' },
            c: { name: 'while (条件式)', kana: 'ホワイル文', syntax: 'while (条件式) {\n    処理;\n}', example: 'int n = 3;\nwhile (n > 0) {\n    printf("%d\\n", n);\n    n--;\n}', snippet: 'int n = 3;\nwhile (n > 0) {\n    printf("%d\\n", n);\n    n--;\n}', note: '0 以外の値が真（True）、0 が偽（False）として判定されます。' }
        },
        relatedTaskIds: [14],
        isFavorite: false
    },
    {
        id: 'def',
        category: 'syntax',
        summary: '処理をまとめて独自の関数を作る',
        desc: 'よく使う処理を名前をつけてまとめ、何度でも呼び出せるようにします。return で結果も返せます。',
        langs: {
            python: { name: 'def 関数名():', kana: 'デフ（関数定義）', syntax: 'def 関数名(引数):\n    処理\n    return 戻り値', example: 'def add(a, b):\n    return a + b\nprint(add(3, 5))', snippet: 'def greet(name):\n    print("こんにちは、" + name + "さん！")\n\ngreet("さくら")', note: '引数や戻り値の型を書かずにシンプルに定義できます。' },
            java: { name: 'メソッド定義', kana: 'メソッド', syntax: 'static 戻り値型 メソッド名(型 引数) {\n    return 値;\n}', example: 'static int add(int a, int b) {\n    return a + b;\n}', snippet: 'static int add(int a, int b) {\n    return a + b;\n}', note: '戻り値と引数すべてに型指定が必要です。' },
            javascript: { name: 'function 関数名()', kana: 'ファンクション', syntax: 'function 関数名(引数) {\n    return 戻り値;\n}', example: 'function add(a, b) {\n    return a + b;\n}\nconsole.log(add(3, 5));', snippet: 'function greet(name) {\n    console.log("こんにちは、" + name + "さん！");\n}', note: 'アロー関数 (a, b) => a + b という書き方もよく使われます。' },
            c: { name: '関数定義', kana: 'かんすう', syntax: '戻り値型 関数名(型 引数) {\n    return 値;\n}', example: 'int add(int a, int b) {\n    return a + b;\n}', snippet: 'int add(int a, int b) {\n    return a + b;\n}', note: '呼び出す箇所より上に関数定義またはプロトタイプ宣言が必要です。' }
        },
        relatedTaskIds: [17, 18],
        isFavorite: false
    },
    {
        id: 'len',
        category: 'io',
        summary: '文字数やリストの要素数を数える',
        desc: '文字列の長さ（文字数）やリスト・辞書に入っているデータの個数を整数で返します。',
        langs: {
            python: { name: 'len() 関数', kana: 'レン（レングス）', syntax: 'len(文字列やリスト)', example: 'print(len("python")) # 6\nprint(len([10, 20])) # 2', snippet: 'word = "python"\nprint(len(word))', note: '文字列・リスト・辞書すべて同じ len() で長さを調べられます。' },
            java: { name: '.length() / .length', kana: 'レングス', syntax: '文字列.length() / 配列.length', example: 'System.out.println("python".length()); // 6', snippet: '"python".length()', note: '文字列は () 付きメソッド、配列はフィールドで .length です。' },
            javascript: { name: '.length プロパティ', kana: 'レングス', syntax: '文字列.length / 配列.length', example: 'console.log("python".length); // 6\nconsole.log([10, 20].length); // 2', snippet: '"python".length', note: '文字列も配列も共通で .length で長さを取得できます。' },
            c: { name: 'strlen() 関数', kana: 'エスティーアール・レン', syntax: 'strlen(文字列)', example: '#include <string.h>\nprintf("%zu\\n", strlen("python"));', snippet: 'strlen("python")', note: '<string.h> が必要です。終端文字 \\0 の直前までのバイト数を返します。' }
        },
        relatedTaskIds: [11, 16],
        isFavorite: false
    },
    {
        id: 'list',
        category: 'types',
        summary: '複数のデータをまとめて管理・追加する',
        desc: '複数の値に順番をつけて1つの変数にまとめます。append() で末尾に新しい要素を追加できます。',
        langs: {
            python: { name: 'リスト [] / .append()', kana: 'リスト / アペンド', syntax: 'items = ["a", "b"]\nitems.append("c")', example: 'fruits = ["りんご", "みかん"]\nfruits.append("ぶどう")\nprint(fruits[0])', snippet: 'items = ["りんご", "みかん"]\nitems.append("ぶどう")\nprint(items)', note: '先頭の番号は 0 番から始まります。末尾は [-1] で取得できます。' },
            java: { name: 'ArrayList / .add()', kana: 'アレイリスト', syntax: 'ArrayList<String> list = new ArrayList<>();\nlist.add("c");', example: 'ArrayList<String> fruits = new ArrayList<>();\nfruits.add("りんご");', snippet: 'ArrayList<String> list = new ArrayList<>();\nlist.add("りんご");', note: 'java.util.ArrayList の import が必要です。' },
            javascript: { name: '配列 [] / .push()', kana: 'はいれつ / プッシュ', syntax: 'const items = ["a", "b"];\nitems.push("c");', example: 'const fruits = ["りんご", "みかん"];\nfruits.push("ぶどう");\nconsole.log(fruits[0]);', snippet: 'const items = ["りんご", "みかん"];\nitems.push("ぶどう");', note: 'JavaScript では追加メソッド名が append ではなく push() です。' },
            c: { name: '配列 []', kana: 'はいれつ', syntax: 'int nums[3] = {10, 20, 30};', example: 'int nums[3] = {10, 20, 30};\nprintf("%d\\n", nums[0]);', snippet: 'int nums[3] = {10, 20, 30};', note: 'C言語の基本配列は宣言時にサイズ固定で、後から自動拡張はできません。' }
        },
        relatedTaskIds: [8, 15, 16],
        isFavorite: false
    },
    {
        id: 'random',
        category: 'io',
        summary: 'ランダムな数や要素を選ぶ',
        desc: 'import random を使うと、さいころ・じゃんけん・おみくじなどのランダム処理が簡単に作れます。',
        langs: {
            python: { name: 'random.randint() / choice()', kana: 'ランダム', syntax: 'import random\nrandom.randint(1, 6)', example: 'import random\nprint(random.randint(1, 6))\nprint(random.choice(["大吉", "中吉"]))', snippet: 'import random\nprint(random.choice(["大吉", "中吉", "小吉"]))', note: 'randint(1, 6) は 1 から 6 まで（両端を含む）の整数を返します。' },
            java: { name: 'Random.nextInt()', kana: 'ランダム', syntax: 'Random r = new Random();\nint n = r.nextInt(6) + 1;', example: 'Random r = new Random();\nSystem.out.println(r.nextInt(6) + 1);', snippet: 'Random r = new Random();\nint n = r.nextInt(6) + 1;', note: 'nextInt(6) は 0〜5 を返すため +1 します。' },
            javascript: { name: 'Math.random()', kana: 'マス・ランダム', syntax: 'Math.floor(Math.random() * 6) + 1', example: 'const dice = Math.floor(Math.random() * 6) + 1;\nconsole.log(dice);', snippet: 'const dice = Math.floor(Math.random() * 6) + 1;', note: 'Math.random() は 0 以上 1 未満の小数を返します。' },
            c: { name: 'rand() 関数', kana: 'ランド', syntax: 'srand(time(NULL));\nint n = rand() % 6 + 1;', example: '#include <stdlib.h>\nint dice = rand() % 6 + 1;', snippet: 'int dice = rand() % 6 + 1;', note: '毎回変えるには srand(time(NULL)) でシード初期化します。' }
        },
        relatedTaskIds: [],
        isFavorite: false
    },
    {
        id: 'dict',
        category: 'types',
        summary: '名前（キー）と値のペアで管理する',
        desc: '「商品名 → 値段」のように、名前（キー）を使って値を取り出せるデータ構造です。',
        langs: {
            python: { name: '辞書型 {キー: 値}', kana: 'ディクト（辞書）', syntax: 'prices = {"りんご": 120}\nprint(prices["りんご"])', example: 'prices = {"りんご": 120, "バナナ": 100}\nprint(prices["りんご"]) # 120', snippet: 'prices = {"りんご": 120, "バナナ": 100}\nprint(prices["りんご"])', note: '波括弧 {} の中に「キー: 値」をカンマ区切りで並べます。' },
            java: { name: 'HashMap<K, V>', kana: 'ハッシュマップ', syntax: 'HashMap<String, Integer> map = new HashMap<>();\nmap.put("りんご", 120);', example: 'HashMap<String, Integer> prices = new HashMap<>();\nprices.put("りんご", 120);\nSystem.out.println(prices.get("りんご"));', snippet: 'HashMap<String, Integer> map = new HashMap<>();\nmap.put("りんご", 120);', note: '値の取得は .get(キー) メソッドを使います。' },
            javascript: { name: 'オブジェクト {キー: 値}', kana: 'オブジェクト', syntax: 'const prices = { "りんご": 120 };\nconsole.log(prices["りんご"]);', example: 'const prices = { "りんご": 120, "バナナ": 100 };\nconsole.log(prices["りんご"]);', snippet: 'const prices = { "りんご": 120, "バナナ": 100 };', note: 'JavaScript のオブジェクトや Map で同様に扱えます。' },
            c: { name: '構造体 struct', kana: 'ストラクト（構造体）', syntax: 'struct Item { char name[32]; int price; };', example: 'struct Item a = {"apple", 120};\nprintf("%d\\n", a.price);', snippet: 'struct Item { char name[32]; int price; };', note: 'C言語には組み込み辞書型が無いため、構造体配列などで表現します。' }
        },
        relatedTaskIds: [20],
        isFavorite: false
    }
];

const projectsData = {
    'janken_game': {
        name: 'janken_game',
        desc: 'じゃんけんの手を判定して勝敗を出すミニゲームプログラム。',
        scenario: '自分の手（グー）とCPUのランダムな手を表示し、rules.py の judge 関数を使って「あいこ」「勝ち！」「負け…」の勝敗結果を出力したい。',
        updated: '2026/11/16 10:15',
        files: {
            'main.py': `# [main.py] じゃんけんゲーム\nimport random\n\nuser_hand = "グー"\ncpu_hand = random.choice(["グー", "チョキ", "パー"])\nprint(f"あなた: {user_hand} / CPU: {cpu_hand}")\nif user_hand == cpu_hand:\n    print("結果: あいこ")\nelse:\n    print("結果: 勝負あり！")\n`,
            'rules.py': `# [rules.py] 勝敗判定ルール\ndef judge(u, c):\n    if u == c:\n        return "あいこ"\n    return "勝ち！"\n`
        }
    },
    'calc_tool': {
        name: 'calc_tool',
        desc: '税込み計算や割り勘計算を行う計算スクリプト集。',
        scenario: '商品の価格（1000円）に対して消費税10%を加えた税込金額を計算し、「税込: 1100円」のように分かりやすく画面へ表示したい。',
        updated: '2026/11/15 16:30',
        files: {
            'main.py': `# [main.py] 計算ツール\nprice = 1000\nprint("税込: " + str(int(price * 1.1)) + "円")\n`,
            'math_utils.py': `# [math_utils.py]\ndef calc(p):\n    return int(p * 1.1)\n`
        }
    }
};

/**
 * ガイドツアー専用の体験問題（通常の課題データ・学習履歴・SQLite 進捗は一切汚さない）
 */
const TOUR_PRACTICE_TASK = {
    id: 9999,
    taskId: 'tour_guide_practice',
    isTourPractice: true,
    category: 'output',
    difficulty: 'easy',
    diffLabel: 'ガイド体験',
    title: '',
    desc: '',
    time: '1分',
    stdin: '',
    expected: 'こんにちは！CodeLab',
    code: 'print("こんにちは！CodeLab")\n',
    relatedDictIds: ['print'],
    requirements: [
        { reqId: 'req_1', description: 'print() 関数で出力していること', points: 25, checkType: 'contains_call', tokens: ['print'] },
        { reqId: 'req_2', description: 'あいさつの文字列が出力されていること', points: 25, checkType: 'non_empty', tokens: [] }
    ],
    testCases: [
        { caseId: 'tc_1', input: '', expectedOutput: 'こんにちは！CodeLab', points: 30, isHidden: false }
    ],
    limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
};

// ツアー各ステップの文言（title / text / tip / label / doneLabel）は locales/adult.json から自動注入する
const tourSteps = [
    { view: 'tasks', target: '#headerSearchArea', title: '', text: '', tip: '' },
    { view: 'tasks', target: '#btnOpenCustomTaskCreator', title: '', text: '', tip: '' },
    { view: 'tour-practice', target: '#codeEditor', title: '', text: '', tip: '' },
    {
        view: 'tour-practice',
        target: '#tour-run-btn',
        title: '',
        text: '',
        tip: '',
        waitForAction: { type: 'custom', eventName: 'tour_run_complete', label: '', doneLabel: '' }
    },
    { view: 'tour-practice', target: '#editorConsolePanel', title: '', text: '', tip: '' },
    {
        view: 'tour-practice',
        target: '#btnToggleProblemPip',
        prepare: 'closePip',
        title: '',
        text: '',
        tip: '',
        waitForAction: { type: 'click', selector: '#btnToggleProblemPip', label: '', doneLabel: '' }
    },
    { view: 'tour-practice', target: '#problemPipWindow', prepare: 'ensurePipOpen', onLeave: 'closePip', title: '', text: '', tip: '' },
    { view: 'tour-practice', target: '#taskAiUsageBanner', title: '', text: '', tip: '' },
    { view: 'tour-practice', target: '#rightAiBox', ensureDockVisible: true, title: '', text: '', tip: '' },
    {
        view: 'tour-practice',
        target: '#aiChatInlineHeader',
        ensureDockVisible: true,
        prepare: 'closeChat',
        title: '',
        text: '',
        tip: '',
        waitForAction: { type: 'click', selector: '#aiChatInlineHeader', label: '', doneLabel: '' }
    },
    {
        view: 'tour-practice',
        target: '#rightDictAccordionHeader',
        ensureDockVisible: true,
        prepare: 'closeDict',
        title: '',
        text: '',
        tip: '',
        waitForAction: { type: 'click', selector: '#rightDictAccordionHeader', label: '', doneLabel: '' }
    },
    { view: 'projects', target: '#projectCardGrid', title: '', text: '', tip: '' },
    { view: 'history', target: '#view-history-container', title: '', text: '', tip: '' },
    { view: 'dict-view', target: '#view-dict-container', title: '', text: '', tip: '' },
    {
        view: 'settings',
        settingsCategory: 'display',
        target: '#settingsTabBtn-layout',
        title: '',
        text: '',
        tip: '',
        waitForAction: { type: 'click', selector: '#settingsTabBtn-layout', label: '', doneLabel: '' }
    },
    { view: 'settings', settingsCategory: 'layout', target: '#settingsPreviewColumn', title: '', text: '', tip: '' }
];