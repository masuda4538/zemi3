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
        title: '課題03: 年齢を表示しよう',
        desc: '変数 age に 10 を代入し、「ねんれいは 10さいです」と出力します。',
        time: '5分',
        expected: 'ねんれいは 10さいです',
        code: `# 年齢(10歳)を表示するプログラムを作ろう！\nage = 10\nprint("ねんれいは " + str(age) + "さいです")\n`,
        relatedDictIds: ['print', 'str'],
        requirements: [
            { reqId: 'req_1', description: '変数 age を定義・使用していること', points: 20, checkType: 'contains_identifier', tokens: ['age'] },
            { reqId: 'req_2', description: 'print() 関数で出力していること', points: 15, checkType: 'contains_call', tokens: ['print'] },
            { reqId: 'req_3', description: 'str() または f文字列 で数値を文字とつないでいること', points: 15, checkType: 'contains_any', tokens: ['str(', 'f"', "f'"] }
        ],
        testCases: [
            { caseId: 'tc_1', input: '', expectedOutput: 'ねんれいは 10さいです', points: 30, isHidden: false }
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
        title: '課題10: 入力した数字を2倍しよう',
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
            python: { name: 'input() 関数', kana: 'インプット', syntax: 'name = input("お名前は？")', example: 'age = input("年齢を入れてね: ")\nprint(age + "歳ですね")', snippet: 'name = input("お名前は？: ")', note: '入力された値は常に「文字列(str)」型になります。' },
            java: { name: 'Scanner.nextLine()', kana: 'スキャナー・ネクストライン', syntax: 'Scanner sc = new Scanner(System.in);\nString name = sc.nextLine();', example: 'Scanner sc = new Scanner(System.in);\nString age = sc.nextLine();\nSystem.out.println(age + "歳ですね");', snippet: 'Scanner sc = new Scanner(System.in);\nString name = sc.nextLine();', note: 'import java.util.Scanner; が必要です。' },
            javascript: { name: 'prompt()', kana: 'プロンプト', syntax: 'let name = prompt("お名前は？");', example: 'let age = prompt("年齢を入れてね:");\nconsole.log(age + "歳ですね");', snippet: 'let name = prompt("お名前は？:");', note: 'ブラウザでは prompt() ダイアログで入力できます。' },
            c: { name: 'scanf() 関数', kana: 'スキャン・エフ', syntax: 'scanf("%d", &変数名);', example: 'int age;\nscanf("%d", &age);', snippet: 'scanf("%d", &age);', note: '変数のアドレス（&変数名）を指定します。' }
        },
        relatedTaskIds: [9, 10],
        isFavorite: false
    },
    {
        id: 'str',
        category: 'types',
        summary: '数字を文字の仲間に変換する',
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
        summary: '文字を整数の仲間に変換する',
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
            python: { name: 'for文 / range()', kana: 'フォー / レンジ', syntax: 'for i in range(回数):\n    繰り返す処理', example: 'for i in range(3):\n    print("やっほー")', snippet: 'for i in range(3):\n    print("こんにちは")', note: 'range(3) は 0, 1, 2 の3回繰り返します。' },
            java: { name: 'for (初期化; 条件; 加算)', kana: 'フォー文', syntax: 'for (int i = 0; i < 回数; i++) {\n    処理;\n}', example: 'for (int i = 0; i < 3; i++) {\n    System.out.println("やっほー");\n}', snippet: 'for (int i = 0; i < 3; i++) {\n    System.out.println("こんにちは");\n}', note: 'カウンター変数に型宣言（int i = 0）が必要です。' },
            javascript: { name: 'for (初期化; 条件; 加算)', kana: 'フォー文', syntax: 'for (let i = 0; i < 回数; i++) {\n    処理;\n}', example: 'for (let i = 0; i < 3; i++) {\n    console.log("やっほー");\n}', snippet: 'for (let i = 0; i < 3; i++) {\n    console.log("こんにちは");\n}', note: 'カウンター変数 i の初期化、終了条件、増分を1行で定義します。' },
            c: { name: 'for (初期化; 条件; 加算)', kana: 'フォー文', syntax: 'for (int i = 0; i < 回数; i++) {\n    処理;\n}', example: 'for (int i = 0; i < 3; i++) {\n    printf("やっほー\\n");\n}', snippet: 'for (int i = 0; i < 3; i++) {\n    printf("こんにちは\\n");\n}', note: 'C99規格以降ならループ内で int i = 0 と宣言可能です。' }
        },
        relatedTaskIds: [7, 8],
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
    title: '🎓 ガイド体験問題：あいさつを表示しよう',
    desc: 'エディタに入っている print("こんにちは！CodeLab") を「▶ うごかす！」ボタンで実行してみよう！（文字を変えて試してもOK）',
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

const tourSteps = [
    {
        view: 'tasks',
        target: '#headerSearchArea',
        title: '① 課題の検索 ＆ 絞り込み',
        text: '画面上部の検索バーやカテゴリ・難易度・達成状況フィルタを使って、挑戦したい問題をすぐ見つけられます。',
        tip: '/ キーまたは Ctrl+K で検索欄へすぐ移動できます。Ctrl+B で左サイドバーも開閉できます。'
    },
    {
        view: 'tasks',
        target: '#btnOpenCustomTaskCreator',
        title: '② 課題カード ＆ 「自作課題をつくる」',
        text: '課題カードは合格（80点以上）が黄色、100点満点が緑色になり、右上に最高点が出ます。また「自作課題をつくる」から自分だけのお題とテストケースを作成して保存できます。',
        tip: '各カードの「詳細」で問題文を拡大表示、「使う関数」で構文辞書へすぐ飛べます。'
    },
    {
        view: 'tour-practice',
        target: '#codeEditor',
        title: '③ ガイド体験問題 ＆ エディタ操作',
        text: 'ここからはツアー専用の体験問題を使って実際に動かしてみましょう！すでに動くコードが入っているので、そのままでも文字を書き換えても試せます。',
        tip: 'Ctrl++ で文字拡大 ／ Ctrl+- で縮小 ／ Ctrl+0 で標準 ／ Ctrl+ホイールでもサイズ変更できます。'
    },
    {
        view: 'tour-practice',
        target: '#tour-run-btn',
        title: '④ 【体験】「▶ うごかす！」を押して実行しよう',
        text: '実際にハイライトされている「うごかす！」ボタンを押して、ガイド問題の Python コードを実行してみましょう！',
        tip: '実行中は隣の「とめる」ボタンでいつでも強制停止できます（Ctrl+Enter でも実行可能）。',
        waitForAction: {
            type: 'custom',
            eventName: 'tour_run_complete',
            label: '👆「▶ うごかす！」ボタンを押して実行してみよう！',
            doneLabel: '✨ ナイス！コードが実行されたよ！'
        }
    },
    {
        view: 'tour-practice',
        target: '#editorConsolePanel',
        title: '⑤ 出力コンソール ＆ 期待値との差分（Diff）',
        text: '実行結果や2段階自動採点（要件＋テスト＋AI妥当性）の結果がここに表示されます。答えが違うときは「⚖️ 期待値との差分(Diff)」タブで違いを比較できます。',
        tip: 'エディタとコンソールの境界を上下ドラッグで高さ調整でき、複数ファイル実行時はエラージャンプボタンも出ます。'
    },
    {
        view: 'tour-practice',
        target: '#btnToggleProblemPip',
        prepare: 'closePip',
        title: '⑥ 【体験】「PiP」を押して問題文を浮かべてみよう',
        text: '問題文を見ながら書きたいときは「PiP」ボタンが便利です。実際にクリックして、問題ウィンドウが浮かぶのを体験してみましょう！',
        tip: '隣の「問題文・期待結果を大きく見る」からは大きなモーダルでも読めます。',
        waitForAction: {
            type: 'click',
            selector: '#btnToggleProblemPip',
            label: '👆「PiP」ボタンをクリックしてみよう！',
            doneLabel: '✨ PiP が開いたよ！'
        }
    },
    {
        view: 'tour-practice',
        target: '#problemPipWindow',
        prepare: 'ensurePipOpen',
        onLeave: 'closePip',
        title: '⑦ PiP の自由移動・リサイズ ＆ 集中モード',
        text: '浮かんだ PiP は上バーのドラッグで好きな場所へ移動でき、端・角のドラッグや「小 / 中 / 大」ボタンでサイズも変えられます。別の問題や他アプリへ移ると自動で閉じます。',
        tip: 'ツールバー右端の「拡大」ボタンで全画面集中モード（既定 Esc で終了）も使えます。'
    },
    {
        view: 'tour-practice',
        target: '#taskAiUsageBanner',
        title: '⑧ AI利用回数 ＆ 白紙から自力で再挑戦',
        text: '課題演習では AI ヒントやチャットを 2 回以上使うとその挑戦は合格対象外になります。自力で合格を取り直したいときは、ここのボタンからいつでも白紙リセットできます。',
        tip: '自由制作モードでは回数制限なしで自由に AI を利用できます。'
    },
    {
        view: 'tour-practice',
        target: '#rightAiBox',
        ensureDockVisible: true,
        title: '⑨ ローカルAIエラー分析（段階的ヒント ＆ 妥当性メモ）',
        text: 'つまずいたときは第1段階（着眼点）から順番にヒントを確認できます。採点時の「AI妥当性メモ」もここへ表示されます。',
        tip: '画面右上の「AI・辞書」ボタンで右パネル全体をいつでも出し入れできます。'
    },
    {
        view: 'tour-practice',
        target: '#aiChatInlineHeader',
        ensureDockVisible: true,
        prepare: 'closeChat',
        title: '⑩ 【体験】AIチャットをクリックして開いてみよう',
        text: 'AIチャットは答えを直接出さず、重要なポイントだけを教えてくれます。普段は送信欄だけですが、ヘッダーをクリックすると開いて会話履歴が見られます。押してみましょう！',
        tip: '閉じたまま送信→自動で拡大モーダル表示 ／ 開いたまま送信→その場で会話（「拡大」で任意モーダル化可）。',
        waitForAction: {
            type: 'click',
            selector: '#aiChatInlineHeader',
            label: '👆「AIチャット」のヘッダーをクリックしてみよう！',
            doneLabel: '✨ チャットが開いたよ！'
        }
    },
    {
        view: 'tour-practice',
        target: '#rightDictAccordionHeader',
        ensureDockVisible: true,
        prepare: 'closeDict',
        title: '⑪ 【体験】構文辞書をクリックして開いてみよう',
        text: '辞書もアコーディオン式で、必要なときだけ開けます。閉じている間は上のパネルが下まで広がり、開くと自動で上に押し上がって中身が見えます。クリックして体験してみましょう！',
        tip: 'パネル同士の間の空白を上下にドラッグするとサイズ調整できます（チャット⇔辞書の間を動かすとチャットの大きさを保ったまま一緒に動きます）。',
        waitForAction: {
            type: 'click',
            selector: '#rightDictAccordionHeader',
            label: '👆「ピックアップ構文カード」をクリックしてみよう！',
            doneLabel: '✨ 辞書が自動で上がって開いたよ！'
        }
    },
    {
        view: 'projects',
        target: '#projectCardGrid',
        title: '⑫ 自由制作（複数ファイル開発 ＆ 対話入力）',
        text: '自由制作モードではフォルダ内に複数の .py ファイルを作成し、別ファイルを import して本格的に動かせます。input() のリアルタイム対話入力や、制作シナリオ設定による AI レビューにも対応しています。',
        tip: '編集したファイルは 500ms ごとに自動でディスク保存されます。'
    },
    {
        view: 'history',
        target: '#view-history-container',
        title: '⑬ 学習履歴・カルテ ＆ SQLite・DB 同期',
        text: 'これまでの実行・採点記録は PC 内の SQLite に自動保存され、日付別・ステータス別に振り返れます。各行のボタンから該当課題へ直接再挑戦でき、ログイン時はクラウド DB 同期やゲスト記録統合も行えます。',
        tip: 'オフライン中も SQLite に安全保存され、オンライン復帰後に再送できます。'
    },
    {
        view: 'dict-view',
        target: '#view-dict-container',
        title: '⑭ 多言語構文辞書（検索・お気に入り・言語比較）',
        text: 'Python と Java / JavaScript / C言語の書き方を並べて比較でき、お気に入り（★）登録や検索もできます。サンプルコードをエディタへ挿入してそのまま試すことも可能です。',
        tip: '課題の途中で辞書を開いても、Esc または「戻る」で元の課題と入力中コードへ復帰できます。'
    },
    {
        view: 'settings',
        settingsCategory: 'display',
        target: '#settingsTabBtn-layout',
        title: '⑮ 【体験】設定画面で「レイアウト設定」を開いてみよう',
        text: '「画面設定」では白統一ライト／ダークテーマ、6種のプログラミングフォント（プレビュー付き）、コード補完3モード、全画面終了キーを設定できます。次は「レイアウト設定」タブを押してみましょう！',
        tip: '設定はすべて SQLite へ自動保存されます。',
        waitForAction: {
            type: 'click',
            selector: '#settingsTabBtn-layout',
            label: '👆「レイアウト設定」タブをクリックしてみよう！',
            doneLabel: '✨ レイアウト設定が開いたよ！'
        }
    },
    {
        view: 'settings',
        settingsCategory: 'layout',
        target: '#settingsPreviewColumn',
        title: '⑯ レイアウト自由配置 ＆ AIモデル設定（完了）',
        text: 'ここでは問題文・AI分析・チャット・辞書をドラッグ＆ドロップで好きな位置へ配置でき、カスタムレイアウトの保存や幅・高さの調整ができます。隣の「AI設定」タブでは口調切替や gemma3:4b・専用フォルダの .gguf モデル切替ができます！',
        tip: 'このガイドツアーは「設定 → AI設定」の最下部からいつでもやり直せます。'
    }
];