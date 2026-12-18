// ═══════════════════════════════════════════════════════════════
//  アカウント：ログインしていないときの画面
//    ログイン … メールアドレスと パスワード（データベースの user テーブルで 確かめる）
//               あっていたら「この アカウントで 合っていますか？」（アイコン・ニックネーム・ID）を出す → 下の ConfirmAccount
//               「はい、ログインする」で ログイン、「いいえ」で 入力に もどる（「はい」を 押すまで ログインの 記録は しない）
//    新規登録 … ステップごとに進む：① アカウント（メール・ユーザ ID・パスワード）→ ② プロフィール（ニックネーム・姓名・カタカナ・生年月日・性別）
//               → ③ 言語・試験（任意）→ ④ 確認して登録（ステップの名前と項目は register.js の STEPS）
//               ユーザ ID は 自分で 決める。メールアドレスを 入れると、まだ 使われていない ID が 自動で 入る（そのままでも 変えても よい）
//               入力した ID が 使えるかは、入力を 止めて 少し たつと DB に 聞いて 出す（「使えます」／「もう 使われています」）
//    いちばん下の「新規登録」「ログイン」で切りかえる（横にすべって入れかわり、枠の高さもなめらかに変わる）
//    ログイン・登録できたら onLogin(ログインした人, "login" か "register") を呼ぶ → LoginScreen.jsx がようこそ画面を出す
//    使っているところ：起動したときのログインの画面（LoginScreen.jsx）
//      initialMail … ログインの欄に、はじめから入れておく メールアドレス（3 か月使わずにログインし直すとき）
//      notice    … カードの上に出すお知らせ（3 か月たったので、もう一度ログインしてください など）
//  ログイン・新規登録の関数は session.js、入力のチェックは register.js と core/utils/validate.js
//  データベースに つながらない エラーの ときは、下に「くわしく見る」「もう一度つなぐ」を 出す（DbHelp.jsx）
// ═══════════════════════════════════════════════════════════════
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "../core/components/Icon";
import LanguagePicker from "../core/components/LanguagePicker";
import { Field, PasswordInput, GenderPicker, BirthDateSelect, MessageSlot, Spinner } from "../core/components/Form";
import { getGenders, getLanguages } from "../core/storage/account.js";
import { checkLogin, login, register, suggestUserId, checkUserIdFree } from "./session.js";
import { emptyRegister, toRegisterInput, STEPS, stepErrors, firstInvalidStep } from "./register.js";
import { toKatakana, checkUserId } from "../core/utils/validate.js";
import DbHelp from "./DbHelp";   // DB に つながらないときの「くわしく見る」「もう一度つなぐ」
import "./login-form.css";

export default function LoginForm({ onLogin, initialMail = "", notice = "" }) {
  const [mode, setMode] = useState("login");   // "login" か "register"
  const [height, setHeight] = useState(null);  // 中身の高さ（切りかえたときに、なめらかに変えるため）
  const loginRef = useRef(null);
  const registerRef = useRef(null);

  // 見えているほうの高さに合わせる（中身の高さが変わったときも追いかける）
  useLayoutEffect(() => {
    const el = (mode === "login" ? loginRef : registerRef).current;
    const fit = () => setHeight(el.offsetHeight);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode]);

  // 切りかえたら、見えたほうの最初の入力欄にカーソルを置く
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const el = (mode === "login" ? loginRef : registerRef).current;
    setTimeout(() => el?.querySelector("input.input")?.focus({ preventScroll: true }), 200);
  }, [mode]);

  return (
    <div className="acc-login">
      <div className="panel acc-login-card">
        <div className="acc-login-head">
          <span className="acc-login-icon"><Icon name="account" /></span>
          <p>{notice || "一度ログインしたら、ログアウトするまで覚えています（3 か月使わなかったときは、もう一度ログインします）。"}</p>
        </div>

        {/* 2 つとも置いておき、見えていないほうは隠す（inert：押せない・Tab で入れない）。入力した内容は残る */}
        <div className="acc-login-body" style={{ height: height ?? undefined }}>
          <div ref={loginRef} className={`acc-pane is-login${mode === "login" ? " on" : ""}`} inert={mode !== "login"}>
            <LoginTab onLogin={onLogin} onRegister={() => setMode("register")} initialMail={initialMail} />
          </div>
          <div ref={registerRef} className={`acc-pane is-register${mode === "register" ? " on" : ""}`} inert={mode !== "register"}>
            <RegisterForm onLogin={onLogin} onSwitch={() => setMode("login")} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ───────── ログイン ─────────
//  ① メールアドレスと パスワードを 確かめる（checkLogin）→ ② 「この アカウントで 合っていますか？」→ ③「はい」で ログイン（login）
function LoginTab({ onLogin, onRegister, initialMail = "" }) {
  const [mail, setMail] = useState(initialMail);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");          // 「つながりました」など
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState(null);  // 確かめて 見つかった 人 { userId, name, avatar, color }（確認を 出している あいだ）
  const formRef = useRef(null);

  // ① 確かめる
  const submit = async (e) => {
    e.preventDefault();
    if (!mail.trim()) { setError("メールアドレスを入力してください。"); return; }
    setBusy(true);
    setError(""); setOk("");
    try {
      setFound(await checkLogin(mail, password));
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  // ③「はい、ログインする」
  const accept = async () => {
    setBusy(true);
    try {
      onLogin(await login(mail, password));
    } catch (err) {
      setFound(null);
      setError(String(err));
      setBusy(false);
    }
  };

  // 「いいえ」：入力に もどる（パスワードは 消して、メールアドレスの 欄へ）
  const reject = () => {
    setFound(null);
    setPassword("");
    setOk("ちがう アカウントでした。メールアドレスと パスワードを 確かめてください。");
    setTimeout(() => formRef.current?.querySelector("input.input")?.focus({ preventScroll: true }), 50);
  };

  return (
    <form ref={formRef} className="form acc-form" onSubmit={submit} noValidate>
      <div className="acc-head">
        <h2>おかえりなさい</h2>
        <p>メールアドレスと パスワードを入力してください。</p>
      </div>
      <Field label="メールアドレス">
        <input className="input" type="email" value={mail} onChange={(e) => { setMail(e.target.value); setError(""); setOk(""); }} autoComplete="username" spellCheck={false} autoFocus placeholder="例：taro@example.com" />
      </Field>
      <Field label="パスワード">
        <PasswordInput value={password} onChange={(v) => { setPassword(v); setError(""); }} />
      </Field>
      {/* エラーの場所（空でも高さを取っておく） */}
      <MessageSlot message={error || ok} type={error ? "error" : "ok"} />
      <DbHelp error={error} onFixed={() => { setError(""); setOk("データベースに つながりました。もう一度「ログイン」を 押してください。"); }} />
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy && !found ? <Spinner /> : "ログイン"}
      </button>
      <p className="acc-switch">アカウントをお持ちでない方は <button type="button" onClick={onRegister}>新規登録</button></p>
      {found && <ConfirmAccount user={found} busy={busy} onYes={accept} onNo={reject} />}
    </form>
  );
}

/** 「この アカウントで 合っていますか？」（アイコン・ニックネーム・ユーザ ID）
 *  はい … ログインする ／ いいえ … 入力に もどる。Enter で「はい」、Esc で「いいえ」
 *  画面 全体に 重ねて 出す（createPortal で body の すぐ下に 置く。見た目は login-form.css の .acc-confirm） */
function ConfirmAccount({ user, busy, onYes, onNo }) {
  const yesRef = useRef(null);
  useEffect(() => { yesRef.current?.focus({ preventScroll: true }); }, []);
  const onKey = (e) => {
    if (e.key === "Escape" && !busy) { e.preventDefault(); e.stopPropagation(); onNo(); }
  };
  return createPortal(
    <div className="acc-confirm" role="dialog" aria-modal="true" aria-labelledby="acc-confirm-title" onKeyDown={onKey}>
      <div className="acc-confirm-card">
        <p id="acc-confirm-title" className="acc-confirm-q">この アカウントで 合っていますか？</p>
        <span className="acc-confirm-avatar" style={user.color ? { "--av": user.color } : undefined}>
          {user.avatar ? <img src={user.avatar} alt="" /> : <span>{[...user.name][0] ?? "?"}</span>}
        </span>
        <b className="acc-confirm-name">{user.name}</b>
        <span className="acc-confirm-id">ユーザ ID：{user.userId}</span>
        <div className="acc-confirm-actions">
          <button type="button" className="btn btn-ghost" onClick={onNo} disabled={busy}>いいえ</button>
          <button ref={yesRef} type="button" className="btn btn-primary" onClick={onYes} disabled={busy}>
            {busy ? <><Spinner />ログインしています…</> : "はい、ログインする"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ───────── 新規登録（ステップごとに進む） ─────────
//  ① アカウント → ② プロフィール → ③ 言語・試験（任意）→ ④ 確認して登録
//  ステップの名前と項目は register.js の STEPS。ここは各ステップの中身（見た目）
function RegisterForm({ onLogin, onSwitch }) {
  const [form, setForm] = useState(emptyRegister);
  const [step, setStep] = useState(0);          // 今のステップ（0 から）
  const [reached, setReached] = useState(0);    // ここまで進んだことがある（上の丸から戻れる）
  const [dir, setDir] = useState("next");       // スライドの向き（"next"：左へ　"prev"：右へ）
  const [touched, setTouched] = useState([]);   // 「次へ」を押したステップ（エラーを出し始める）
  const [genders, setGenders] = useState([]);
  const [languages, setLanguages] = useState([]);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");          // 「つながりました」
  const [busy, setBusy] = useState(false);
  const stepRef = useRef(null);
  const mounted = useRef(false);
  const last = STEPS.length - 1;

  useEffect(() => {
    getGenders().then(setGenders).catch((e) => setError(String(e)));
    getLanguages().then(setLanguages).catch((e) => setError(String(e)));
  }, []);

  // ステップが変わったら、最初の入力欄（エラーがあればその欄）にカーソルを置く
  // 入力欄のないステップ（言語・試験、確認）は「次へ」ボタンに置く（Enter で進める）
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }   // 最初はログインのタブが見えているので何もしない
    const el = stepRef.current;
    if (!el) return;
    const target = el.querySelector(".has-error input, .has-error select")
      ?? (STEPS[step].fields.length ? el.querySelector("input.input, select") : null);
    (target ?? el.closest("form")?.querySelector(".reg-next"))?.focus({ preventScroll: true });
  }, [step, last]);

  const set = (key) => (value) => { setError(""); setOk(""); setForm((f) => ({ ...f, [key]: value })); };

  // ───── ユーザ ID ─────
  //  idEdited … 自分で ID を 書きかえたか（書きかえるまでは、メールアドレスに 合わせて 自動で 入れなおす）
  //  idState  … ID の ようす：""（まだ）／"checking"（確かめている）／"ok"（使える）／"ng"（使えない）
  const [idEdited, setIdEdited] = useState(false);
  const [idState, setIdState] = useState("");
  // メールアドレスが 変わったら（自分で 書きかえていなければ）、まだ 使われていない ID を 入れる（入力が 止まって 0.4 秒後）
  useEffect(() => {
    if (idEdited || !form.mail.includes("@")) return;
    const t = setTimeout(() => {
      suggestUserId(form.mail).then((id) => setForm((f) => ({ ...f, userId: id, idTaken: { id: "", message: "" } }))).catch(() => { /* DB に つながらない ときは 自分で 入れる */ });
    }, 400);
    return () => clearTimeout(t);
  }, [form.mail, idEdited]);
  // ID が 変わったら、使えるかを DB に 聞く（入力が 止まって 0.4 秒後。形が ちがう ときは 聞かない）
  useEffect(() => {
    const id = form.userId.trim();
    if (!id || checkUserId(id)) { setIdState(""); return; }
    setIdState("checking");
    let alive = true;
    const t = setTimeout(async () => {
      const message = await checkUserIdFree(id);
      if (!alive) return;
      const taken = message.includes("使われて");
      setIdState(message ? (taken ? "ng" : "") : "ok");
      setForm((f) => (f.userId.trim() === id ? { ...f, idTaken: taken ? { id, message } : { id: "", message: "" } } : f));
      if (taken) setTouched((tt) => (tt.includes(0) ? tt : [...tt, 0]));   // もう 使われていたら すぐ エラーを 出す
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [form.userId]);
  // 「おまかせ」：自分で 書いた ID を やめて、自動の ID に もどす
  const autoId = () => { setIdEdited(false); suggestUserId(form.mail).then((id) => set("userId")(id)).catch((e) => setError(String(e))); };
  const errors = touched.includes(step) ? stepErrors(form, step) : {};

  const go = (next) => {
    setError("");
    setDir(next > step ? "next" : "prev");
    setStep(next);
    setReached((r) => Math.max(r, next));
  };

  // 先へ進む：そこまでのステップに入力の足りないところがあれば、そのステップでエラーを出す
  const goForward = (target) => {
    if (target > 0 && idState === "checking") return;   // ID を 確かめている とちゅう（すぐ 終わるので もう一度 押す）
    const bad = firstInvalidStep(form, target);
    if (bad === -1) { go(target); return; }
    setTouched((t) => (t.includes(bad) ? t : [...t, bad]));
    if (bad !== step) go(bad);
  };

  // 上の丸を押したとき
  const jump = (i) => (i < step ? go(i) : goForward(i));

  // 「次へ」（入力中に Enter でも）／最後のステップでは「登録してはじめる」
  const submit = async (e) => {
    e.preventDefault();
    if (step < last) { goForward(step + 1); return; }
    const bad = firstInvalidStep(form);
    if (bad !== -1) { goForward(bad + 1); return; }
    setBusy(true); setError("");
    try {
      onLogin(await register(toRegisterInput(form)), "register");
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  };

  const nextLabel = step === last
    ? (busy ? <><Spinner />登録しています…</> : "登録してはじめる")
    : STEPS[step].optional && form.languageIds.length === 0 ? "スキップして次へ" : "次へ";

  return (
    <form className="form acc-form reg-form" onSubmit={submit} noValidate>
      <Stepper step={step} reached={reached} onJump={jump} />

      <div className="reg-viewport">
        <div key={step} ref={stepRef} className={`reg-step slide-${dir}`}>
          <div className="acc-head">
            <h2>{STEPS[step].title}{STEPS[step].optional && <span className="badge badge-opt">任意</span>}</h2>
            <p>{STEPS[step].desc}</p>
          </div>

          {step === 0 && (
            <div className="reg-fields">
              <Field label="メールアドレス" help="ログインに 使います" error={errors.mail}>
                <input className="input" type="email" value={form.mail} onChange={(e) => set("mail")(e.target.value)} autoComplete="email" spellCheck={false} />
              </Field>
              {/* ユーザ ID：メールアドレスから 自動で 入る（まだ 使われていない ID）。自分で 変えても よい */}
              <Field label="ユーザ ID" error={errors.userId || (idState === "ng" ? form.idTaken.message : "")}
                help={idState === "ok" ? <span className="id-ok"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>この ID は 使えます</span>
                  : idState === "checking" ? "使えるか 確かめています…"
                  : "半角の 英字・数字・「_」で 3〜16 文字。あとから 変えられません"}>
                <div className="id-input">
                  <input className="input" value={form.userId} onChange={(e) => { setIdEdited(true); set("userId")(e.target.value.replace(/\s/g, "")); }} spellCheck={false} autoComplete="off" maxLength={16} placeholder="メールアドレスを 入れると 自動で 入ります" />
                  {idEdited && <button type="button" className="id-auto" onClick={autoId} title="まだ 使われていない ID を 自動で 入れる">おまかせ</button>}
                </div>
              </Field>
              <Field label="パスワード" help="8〜64 文字" error={errors.password}>
                <PasswordInput value={form.password} onChange={set("password")} autoComplete="new-password" />
              </Field>
              <Field label="パスワード（確認）" reserve error={errors.confirm}>
                <PasswordInput value={form.confirm} onChange={set("confirm")} autoComplete="new-password" />
              </Field>
            </div>
          )}

          {step === 1 && (
            <div className="reg-fields">
              <Field label="ニックネーム" help="広場や フレンドの一覧に 出る 名前" error={errors.name}>
                <input className="input" value={form.name} onChange={(e) => set("name")(e.target.value)} autoComplete="nickname" />
              </Field>
              {/* 名前：姓と名を 別々に（漢字。外国の人は 本名）。その下に カタカナ（ひらがなで 入れても、欄から 出ると カタカナになる） */}
              <div className="reg-row">
                <Field label="姓" reserve error={errors.lastName}>
                  <input className="input" value={form.lastName} onChange={(e) => set("lastName")(e.target.value)} autoComplete="family-name" placeholder="例：田中 ／ Smith" />
                </Field>
                <Field label="名" reserve error={errors.firstName}>
                  <input className="input" value={form.firstName} onChange={(e) => set("firstName")(e.target.value)} autoComplete="given-name" placeholder="例：太郎 ／ Emily" />
                </Field>
              </div>
              <div className="reg-row">
                <Field label="姓（カタカナ）" reserve error={errors.lastNameKana}>
                  <input className="input" value={form.lastNameKana} onChange={(e) => set("lastNameKana")(e.target.value)} onBlur={(e) => set("lastNameKana")(toKatakana(e.target.value))} placeholder="例：タナカ ／ スミス" />
                </Field>
                <Field label="名（カタカナ）" reserve error={errors.firstNameKana}>
                  <input className="input" value={form.firstNameKana} onChange={(e) => set("firstNameKana")(e.target.value)} onBlur={(e) => set("firstNameKana")(toKatakana(e.target.value))} placeholder="例：タロウ ／ エミリー" />
                </Field>
              </div>
              <Field label="生年月日" reserve error={errors.birth}>
                <BirthDateSelect value={form.birth} onChange={set("birth")} />
              </Field>
              <Field label="性別" reserve error={errors.genderId}>
                <GenderPicker genders={genders} value={form.genderId} onChange={set("genderId")} />
              </Field>
            </div>
          )}

          {step === 2 && (
            <LanguagePicker
              languages={languages}
              selected={form.languageIds}
              onChange={set("languageIds")}
              onAdded={(lang) => setLanguages((list) => (list.some((l) => l.languageId === lang.languageId) ? list : [...list, lang]))}
            />
          )}

          {step === 3 && <Review form={form} genders={genders} languages={languages} onEdit={go} />}
        </div>
      </div>

      {/* エラーの場所（空でも高さを取っておく） */}
      <MessageSlot message={error || ok} type={error ? "error" : "ok"} />
      <DbHelp error={error} onFixed={() => {
        setError(""); setOk("データベースに つながりました。");
        getGenders().then(setGenders).catch((e) => setError(String(e)));      // 一覧を 読みなおす
        getLanguages().then(setLanguages).catch((e) => setError(String(e)));
      }} />
      <div className="reg-actions">
        {step > 0
          ? <button type="button" className="btn btn-ghost" onClick={() => go(step - 1)} disabled={busy}>戻る</button>
          : <span />}
        <button type="submit" className="btn btn-primary reg-next" disabled={busy}>{nextLabel}</button>
      </div>
      <p className="acc-switch">アカウントをお持ちの方は <button type="button" onClick={onSwitch}>ログイン</button></p>
    </form>
  );
}

/** 進み具合（①─②─③─④）。進んだことのあるステップは押して戻れる */
function Stepper({ step, reached, onJump }) {
  return (
    <ol className="stepper">
      {STEPS.map((s, i) => {
        const state = i === step ? "current" : i < step ? "done" : i <= reached ? "visited" : "todo";
        return (
          <li key={s.key} className={`step is-${state}${i < step ? " line-on" : ""}`}>
            <button type="button" onClick={() => onJump(i)} disabled={i === step || i > reached} aria-current={i === step ? "step" : undefined}>
              <span className="step-dot">
                {state === "done"
                  ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                  : i + 1}
              </span>
              <span className="step-label">{s.title}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** ④ 確認：入力した内容の一覧（「変更」でそのステップへ戻る） */
function Review({ form, genders, languages, onEdit }) {
  const gender = genders.find((g) => g.genderId === form.genderId)?.genderName ?? "";
  const langs = languages.filter((l) => form.languageIds.includes(l.languageId));
  const { year, month, day } = form.birth;
  const groups = [
    { step: 0, rows: [["メールアドレス", form.mail.trim()], ["パスワード", "●".repeat(Math.min([...form.password].length, 16))], ["ユーザ ID", form.userId.trim()]] },
    { step: 1, rows: [
      ["ニックネーム", form.name.trim()],
      ["名前", `${form.lastName.trim()} ${form.firstName.trim()}`],
      ["名前（カタカナ）", `${form.lastNameKana.trim()} ${form.firstNameKana.trim()}`],
      ["生年月日", `${year}年 ${month}月 ${day}日`], ["性別", gender],
    ] },
  ];
  return (
    <div className="reg-review">
      {groups.map((g) => (
        <section key={g.step} className="review-group">
          <div className="review-head">
            <span>{STEPS[g.step].title}</span>
            <button type="button" className="review-edit" onClick={() => onEdit(g.step)}>変更</button>
          </div>
          <dl>
            {g.rows.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
          </dl>
        </section>
      ))}
      <section className="review-group">
        <div className="review-head">
          <span>{STEPS[2].title}</span>
          <button type="button" className="review-edit" onClick={() => onEdit(2)}>変更</button>
        </div>
        {langs.length
          ? <div className="chips">{langs.map((l) => <span key={l.languageId} className="chip chip-sm on">{l.languageName}</span>)}</div>
          : <p className="review-none">選んでいません（あとでアカウント画面から選べます）</p>}
      </section>
    </div>
  );
}
