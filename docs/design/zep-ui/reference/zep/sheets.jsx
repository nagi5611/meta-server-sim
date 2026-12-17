/* zepUI再現 — sheets: chat / settings / menu / participants / notice / profile / invite / apps */
var useState = React.useState, useEffect = React.useEffect, useRef = React.useRef;

/* ---------- シート共通 ---------- */
function Sheet({ open, onClose, children, className = "", label, scrim = true }) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [open, onClose]);
  return (
    <>
      {scrim && <div className={"scrim" + (open ? " on" : "")} onClick={onClose} />}
      <section className={"sheet " + className + (open ? " on" : "")}
        aria-hidden={!open} role="dialog" aria-modal="true" data-screen-label={label}>
        {children}
      </section>
    </>
  );
}

function SheetHead({ title, count, onClose, right, back }) {
  return (
    <>
      <div className="grip" />
      <div className="sheet-head">
        {back && <button className="sheet-close" onClick={back} aria-label="戻る"><MIcon name="back" size={18} /></button>}
        <h2>{title}</h2>
        {count && <span className="count">{count}</span>}
        <span className="grow" />
        {right}
        <button className="sheet-close" onClick={onClose} aria-label="閉じる"><MIcon name="close" size={18} /></button>
      </div>
    </>
  );
}

/* ---------- チャット ---------- */
function ChatSheet({ open, onClose, items, react, draft, setDraft, send, tab, setTab, ai, setAi }) {
  const [picker, setPicker] = useState(false);
  const n = items.filter((i) => i.t === "msg").length;
  return (
    <Sheet open={open} onClose={onClose} className="chat-sheet" label="チャット">
      <SheetHead title="チャット" count={n + "件"} onClose={onClose} />
      <div className="chat-tabs">
        <button className={"tab" + (tab === "all" && !ai ? " on" : "")} onClick={() => { setTab("all"); setAi(false); }}>全体</button>
        <button className={"tab" + (tab === "dm" && !ai ? " on" : "")} onClick={() => { setTab("dm"); setAi(false); }}>プライベート</button>
        <span className="sp" />
        <button className={"tab ai" + (ai ? " on" : "")} onClick={() => setAi((v) => !v)}>
          <MIcon name="sparkle" size={13} /> AI
        </button>
      </div>

      {tab === "dm" && !ai ? (
        <div className="row-list" style={{ flex: 1 }}>
          <div style={{ padding: "12px 14px 4px" }}>
            <div className="seg2"><button className="on">受信トレイ</button><button>送信済み</button></div>
          </div>
          {[["kuma", "クマ", "あ", "21:04"], ["mairuka", "マイルカ", "愛知医科大学に行くんですか？", "13:58"], ["garagara", "ガラガラヘビ", "曇り空", "14:01"], ["kangaroo", "カンガルー", "この辺の木陰でしょ…", "14:06"]].map(([k, nm, t, time]) => (
            <button className="dm-row" key={k}>
              <span className="ava"><img src={PEOPLE[k].img} alt="" /></span>
              <span className="tx"><b>{nm}</b><small>{t}</small></span>
              <span className="t">{time}</span>
            </button>
          ))}
          <div className="hint" style={{ padding: "14px 14px 24px", margin: 0 }}>
            ダイレクトメッセージは1対1のチャットです。同じマップにいない相手とも話せます。
          </div>
        </div>
      ) : (
        <ChatThread items={items} onReact={react} hint={ai ? (
          <div className="ai-card">
            <b>AI アシスタント</b>
            <p>このマップは「受験勉強お役立ちブース」です。17:00 から Q3 の解説があります。何を聞きたいですか？</p>
            <div className="ai-chips">
              <button onClick={() => setDraft("Q3の答えを教えて")}>Q3の答えを教えて</button>
              <button onClick={() => setDraft("次のクイズは何時？")}>次のクイズは？</button>
              <button onClick={() => setDraft("このマップの歩き方")}>歩き方</button>
            </div>
          </div>
        ) : null} />
      )}

      <div className="chatbar" style={{ position: "relative" }}>
        {picker && (
          <div className="emoji-pop">
            {PICKER.map((e) => <button key={e} onClick={() => setDraft(draft + e)}>{e}</button>)}
          </div>
        )}
        <div className="input">
          <textarea rows={1} value={draft} placeholder="チャットを入力してください"
            onChange={(e) => setDraft(e.target.value)}
            onInput={(e) => {
              e.target.style.height = "32px";
              e.target.style.height = Math.min(e.target.scrollHeight, 88) + "px";
            }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        </div>
        <button className={"send" + (draft.trim() ? " ready" : "")} onClick={send} aria-label="送信">
          <MIcon name="sendUp" size={21} />
        </button>
        <button className="ico" onClick={() => setPicker((v) => !v)} aria-label="絵文字">
          <MIcon name="emoji" size={20} />
        </button>
      </div>
    </Sheet>
  );
}

/* ---------- 設定 ---------- */
const SETTING_TABS = [
  { key: "audio", label: "オーディオ/ビデオ", icon: "micro" },
  { key: "avatar", label: "アバター", icon: "people" },
  { key: "notice", label: "通知", icon: "bell" },
  { key: "display", label: "画面", icon: "display" },
  { key: "other", label: "その他", icon: "gearInner" },
];

function SettingsDetail({ tab, close, s, set }) {
  const meta = SETTING_TABS.find((t) => t.key === tab);
  const [testing, setTesting] = useState(false);
  const [level, setLevel] = useState(0.42);
  const [perm, setPerm] = useState("全員");

  useEffect(() => {
    if (!testing) return;
    const id = setInterval(() => setLevel(0.25 + Math.random() * 0.7), 220);
    return () => clearInterval(id);
  }, [testing]);

  return (
    <>
      <div className="detail-head">
        <button className="sheet-close" onClick={close} aria-label="戻る"><MIcon name="back" size={18} /></button>
        <h3>{meta ? meta.label : ""}</h3>
      </div>
      <div className="detail-body">
        {tab === "audio" && (
          <>
            <p className="hint">カメラとマイクをオンにしない限り、他のユーザーはあなたの映像や音声を見る・聞くことはできません。</p>
            <div className="preview">
              {s.camOn ? (
                <>
                  <div style={{
                    position: "absolute", inset: 0, display: "grid", placeItems: "center",
                    background: "radial-gradient(circle at 50% 36%,#4a4956,#26252d 74%)",
                  }}>
                    <img src={AVATARS.me} alt="" style={{ width: 62, height: 62, borderRadius: 12, opacity: .96 }} />
                  </div>
                  <span style={{ position: "absolute", left: 10, bottom: 10, fontSize: 10.5, color: "#fff", background: "rgba(0,0,0,.42)", padding: "2px 6px", borderRadius: 4 }}>プレビュー</span>
                </>
              ) : (
                <div className="camoff"><MIcon name="camOff" size={22} color="#7c7d8b" /><span>カメラはオフです</span></div>
              )}
              <button className="toggle-cam" onClick={() => set("camOn", !s.camOn)}>{s.camOn ? "カメラを停止" : "カメラをテスト"}</button>
            </div>

            <div className="field">
              <label>カメラ</label>
              <select className="select" defaultValue="0">
                <option>HP HD Camera (30c9:0008)</option>
                <option>Integrated Camera (13d3:56f8)</option>
                <option>OBS Virtual Camera</option>
              </select>
            </div>
            <div className="field">
              <label>マイク</label>
              <select className="select" defaultValue="0">
                <option>マイク配列 (Realtek(R) Audio)</option>
                <option>ステレオ ミキサー (Realtek(R) Audio)</option>
                <option>USB Microphone</option>
              </select>
              <div className="meter">
                {Array.from({ length: 26 }).map((_, i) => <i key={i} className={testing && i / 26 < level ? "hot" : ""} />)}
              </div>
            </div>
            <div className="field">
              <label>スピーカー</label>
              <select className="select" defaultValue="0">
                <option>スピーカー (Realtek(R) Audio)</option>
                <option>ヘッドホン (Realtek(R) Audio)</option>
              </select>
            </div>
            <div className="btn-row">
              <button className="btn2 ghost" onClick={() => setTesting((v) => !v)}>{testing ? "テストを停止" : "マイクをテスト"}</button>
              <button className="btn2 primary" onClick={() => set("micOn", true)}>マイクをオン</button>
            </div>
            <div className="note-box">
              <span className="ic"><MIcon name="info" size={15} /></span>
              <span>オーディオ/ビデオの詳しい説明は <b>設定ガイド</b> をご確認ください。</span>
            </div>
          </>
        )}

        {tab === "avatar" && (
          <>
            <p className="hint">アバターの見た目は、同じマップにいる全員に反映されます。</p>
            <div className="preview" style={{ aspectRatio: "16/11" }}>
              <img src={AVATARS.me} alt="" style={{ width: 82, height: 82, borderRadius: 16 }} />
            </div>
            <div className="field">
              <label>アバター</label>
              <select className="select"><option>nagi（冬服）</option><option>nagi（制服）</option><option>nagi（私服）</option></select>
            </div>
            <div className="field">
              <label>アクセサリー枠</label>
              <select className="select"><option>3 / 3 装着中</option><option>メガネ</option><option>リュック</option></select>
            </div>
            <button className="btn2 ghost" style={{ marginTop: 6 }}>アバター選択画面をひらく</button>
            <div className="note-box"><span className="ic"><MIcon name="lock" size={15} /></span><span>一部のアイテムは ZEM での購入が必要です。</span></div>
          </>
        )}

        {tab === "notice" && (
          <>
            <p className="hint">通知の受け取り方とサウンドを設定します。端末側の通知許可も必要です。</p>
            <div className="field">
              <label>通知の範囲</label>
              <div className="seg2">
                {["全員", "フレンドのみ", "オフ"].map((p) => (
                  <button key={p} className={perm === p ? "on" : ""} onClick={() => setPerm(p)}>{p}</button>
                ))}
              </div>
            </div>
            <div className="set-row" style={{ padding: "12px 0", borderBottom: "1px solid #f1f2f6" }}>
              <span className="tx"><b>通知音の音量</b><small>メンション時のみ再生</small></span>
              <span className="val">60%</span>
            </div>
            <div className="note-box"><span className="ic"><MIcon name="bell" size={15} /></span><span>ブラウザの通知許可が必要です。<b>許可する</b></span></div>
          </>
        )}

        {tab === "display" && (
          <>
            <p className="hint">描画品質を下げると、端末の発熱やバッテリー消費を抑えられます。</p>
            <div className="field">
              <label>描画品質</label>
              <div className="seg2">
                {["高", "中", "低"].map((q) => (
                  <button key={q} className={s.quality === q ? "on" : ""} onClick={() => set("quality", q)}>{q}</button>
                ))}
              </div>
            </div>
            <div className="field">
              <label>UIの大きさ</label>
              <div className="seg2">
                {["小", "標準", "大"].map((q) => (
                  <button key={q} className={s.uiScale === q ? "on" : ""} onClick={() => set("uiScale", q)}>{q}</button>
                ))}
              </div>
            </div>
            <div className="set-row" style={{ padding: "12px 0" }}>
              <span className="tx"><b>アニメーション</b><small>アバターの歩行・ダンスを再生</small></span>
              <button className={"tg" + (s.anim ? " on" : "")} onClick={() => set("anim", !s.anim)} aria-pressed={s.anim} />
            </div>
            <div className="note-box"><span className="ic"><MIcon name="info" size={15} /></span><span>縦向きのまま遊ぶ場合は <b>操作スティック</b> をオンにしてください。</span></div>
          </>
        )}

        {tab === "other" && (
          <>
            <div className="field">
              <label>表示名</label>
              <input className="select" style={{ paddingRight: 12 }} defaultValue="nagi" />
            </div>
            <div className="field">
              <label>言語</label>
              <select className="select"><option>日本語</option><option>English</option><option>한국어</option></select>
            </div>
            <div className="field">
              <label>移動速度</label>
              <div className="seg2">
                {["おそい", "ふつう", "はやい"].map((q) => (
                  <button key={q} className={q === "ふつう" ? "on" : ""}>{q}</button>
                ))}
              </div>
            </div>
            <div className="danger-block">
              <div className="group-title" style={{ padding: "8px 0 6px" }}>このマップから退出</div>
              <button className="btn2 danger"><MIcon name="exit" size={17} />マップを退出する</button>
              <div className="note-box" style={{ marginTop: 10 }}>
                <span className="ic"><MIcon name="info" size={15} /></span>
                <span>退出すると、参加中のクイズの進行状況は保存されません。</span>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function SettingsSheet({ open, onClose, s, set }) {
  const [detail, setDetail] = useState(null);
  useEffect(() => { if (!open) setTimeout(() => setDetail(null), 320); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} className="settings-sheet" label="設定">
      <div className="grip" />
      <div className="sheet-head">
        <button className="sheet-close" onClick={() => (detail ? setDetail(null) : onClose())}
          aria-label="戻る" style={{ display: detail ? "grid" : "none" }}>
          <MIcon name="back" size={18} />
        </button>
        <h2>設定</h2>
        <span className="grow" />
        <button className="sheet-close" onClick={onClose} aria-label="閉じる"><MIcon name="close" size={18} /></button>
      </div>
      <div className="settings-slide">
        <div className={"settings-track" + (detail ? " detail" : "")}>
          <div className="settings-pane tabs-pane">
            <div className="group-title">プレイ設定</div>
            {SETTING_TABS.slice(0, 4).map((t) => (
              <button className="set-row" key={t.key} onClick={() => setDetail(t.key)}>
                <span className="lead"><MIcon name={t.icon} size={21} /></span>
                <span className="tx"><b>{t.label}</b></span>
                <span className="val">
                  {t.key === "audio" ? (s.micOn ? "マイクON" : "ミュート中") : t.key === "display" ? s.quality : ""}
                </span>
                <MIcon name="chevron" size={16} style={{ color: "#c9ccd4" }} />
              </button>
            ))}
            <div className="group-title">アカウント</div>
            <button className="set-row" onClick={() => setDetail("other")}>
              <span className="lead"><MIcon name="gearInner" size={21} /></span>
              <span className="tx"><b>その他</b></span>
              <MIcon name="chevron" size={16} style={{ color: "#c9ccd4" }} />
            </button>
            <div style={{ padding: "18px 14px 30px", fontSize: 11.5, color: "var(--ink-40)", lineHeight: 1.7 }}>
              nagi ・ ゲスト ・ v3.42.1
            </div>
          </div>
          <div className="settings-pane">
            {detail && <SettingsDetail tab={detail} close={() => setDetail(null)} s={s} set={set} />}
          </div>
        </div>
      </div>
    </Sheet>
  );
}

/* ---------- メニュー ---------- */
function MenuDrawer({ open, onClose, onOpen }) {
  const items = [
    ["map", "マップ", "マップに戻る"],
    ["peopleOutline", "参加者", "1人が参加中"],
    ["apps", "アプリ", "サイドアプリ"],
    ["invite", "招待", "リンクを共有"],
    ["gear", "設定", ""],
    ["bell", "通知", "未読 3件"],
  ];
  return (
    <Sheet open={open} onClose={onClose} className="menu-sheet" label="メニュー">
      <div className="sheet-head" style={{ borderBottom: 0 }}>
        <h2>メニュー</h2>
        <span className="grow" />
        <button className="sheet-close" onClick={onClose} aria-label="閉じる"><MIcon name="close" size={18} /></button>
      </div>
      <div className="menu-hero">
        <span className="av"><img src={AVATARS.me} alt="" /></span>
        <span className="who"><b>nagi</b><small>受験勉強お役立ちブース</small></span>
      </div>
      {items.map(([ic, label, sub]) => (
        <button className="menu-item" key={label} onClick={() => onOpen(label)}>
          <span className="lead"><MIcon name={ic} size={21} /></span>
          <span className="tx">{label}{sub && <small>{sub}</small>}</span>
          {label === "通知" && <span className="chip">3</span>}
          <MIcon name="chevron" size={15} style={{ color: "#c9ccd4" }} />
        </button>
      ))}
      <div className="menu-foot">
        ZEP ・ v3.42.1<br />
        <span style={{ color: "#b6bac3" }}>メタバースプラットフォーム</span>
      </div>
    </Sheet>
  );
}

/* ---------- 参加者 ---------- */
function ParticipantsSheet({ open, onClose }) {
  const rows = [
    ["me", "nagi", "あなた", false, true],
    ["kuma", "ヒョウ", "ホスト", true, false],
    ["mairuka", "マイルカ", "参加中", false, false],
    ["garagara", "ガラガラヘビ", "ミュート", false, false],
    ["kangaroo", "カンガルー", "カメラオフ", false, false],
  ];
  return (
    <Sheet open={open} onClose={onClose} className="people-sheet" label="参加者">
      <SheetHead title="参加者" count="1 / 50" onClose={onClose} />
      <div className="row-list">
        {rows.map(([k, name, sub, host, me]) => (
          <div className="pcard" key={k}>
            <span className="av"><img src={PEOPLE[k].img} alt="" /></span>
            <span className="tx">
              <b>{name}{host && <span className="host">HOST</span>}{me && <span className="you">YOU</span>}</b>
              <small>{sub}</small>
            </span>
            <span className={"st" + (k === "me" ? " on" : "")}>
              <MIcon name={k === "garagara" ? "micOff" : "mic"} size={16} />
              {k === "kangaroo" && <MIcon name="camOff" size={16} />}
            </span>
          </div>
        ))}
        <div className="hint" style={{ padding: "14px 14px 24px", margin: 0 }}>
          フレンド以外の参加者とは、同じマップにいる間だけチャットできます。
        </div>
      </div>
    </Sheet>
  );
}

/* ---------- 通知 ---------- */
function NoticeSheet({ open, onClose }) {
  const [read, setRead] = useState({});
  const rows = [
    ["kangaroo", "カンガルー", "この辺の木陰でしちゃおう！野グソはじめて。", "14:06", true],
    ["kangaroo", "カンガルー", "漏れそうよ！決壊しちゃうわよ。", "14:05", true],
    ["garagara", "ガラガラヘビ", "曇り空", "14:01", true],
    ["mairuka", "マイルカ", "愛知医科大学", "13:58", false],
    ["kuma", "クマ", "あ", "12/10 21:04", false],
  ];
  const unread = rows.filter((r, i) => r[4] && !read[i]).length;
  return (
    <Sheet open={open} onClose={onClose} className="notice-sheet" label="通知">
      <SheetHead title="通知" count={unread ? unread + "件 未読" : "すべて既読"} onClose={onClose}
        right={
          <button style={{ fontSize: 12, fontWeight: 700, color: "var(--primary)", padding: "0 4px" }}
            onClick={() => setRead(Object.fromEntries(rows.map((r, i) => [i, true])))}>すべて既読</button>
        } />
      <div className="row-list">
        {rows.map(([k, name, text, time, fresh], i) => (
          <button className={"notice-row" + (fresh && !read[i] ? " unread" : "")} key={i}
            onClick={() => setRead((st) => ({ ...st, [i]: true }))}>
            <span className="ic"><MIcon name={i < 3 ? "chat" : "people"} size={17} /></span>
            <span className="tx">
              <b>{name}{fresh && !read[i] && <span style={{ color: "var(--primary)", fontSize: 10, marginLeft: 6 }}>新着</span>}</b>
              <p>{text}</p>
            </span>
            <span className="t">{time}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/* ---------- プロフィール ---------- */
function ProfileSheet({ open, onClose, s, set }) {
  return (
    <Sheet open={open} onClose={onClose} className="people-sheet" label="プロフィール">
      <SheetHead title="プロフィール" onClose={onClose} />
      <div className="row-list">
        <div className="profile-hero">
          <span className="big"><img src={AVATARS.me} alt="" /></span>
          <b>nagi</b>
          <small>ゲスト ・ 松山南高校</small>
          <span className="chips"><span>ZEP 歴 12日</span><span>フレンド 0</span><span>オンライン</span></span>
        </div>
        <div className="stat-grid">
          <div><b>1h14m</b><small>滞在時間</small></div>
          <div><b>3</b><small>クイズ正解</small></div>
          <div><b>Q3</b><small>進行中</small></div>
        </div>
        <div className="set-row" role="button" tabIndex={0} onClick={() => set("micOn", !s.micOn)}>
          <span className="lead"><MIcon name="mic" size={20} /></span>
          <span className="tx"><b>マイク</b><small>{s.micOn ? "オン" : "ミュート中"}</small></span>
          <span className={"tg" + (s.micOn ? " on" : "")} aria-hidden="true" />
        </div>
        <div className="set-row" role="button" tabIndex={0} onClick={() => set("camOn", !s.camOn)}>
          <span className="lead"><MIcon name="cam" size={20} /></span>
          <span className="tx"><b>カメラ</b><small>{s.camOn ? "オン" : "オフ"}</small></span>
          <span className={"tg" + (s.camOn ? " on" : "")} aria-hidden="true" />
        </div>
        <button className="set-row">
          <span className="lead"><MIcon name="peopleOutline" size={20} /></span>
          <span className="tx"><b>フレンドに追加</b><small>このユーザーをフォローします</small></span>
          <MIcon name="chevron" size={16} style={{ color: "#c9ccd4" }} />
        </button>
        <button className="set-row">
          <span className="lead"><MIcon name="send" size={20} /></span>
          <span className="tx"><b>ダイレクトメッセージ</b><small>1対1で話す</small></span>
          <MIcon name="chevron" size={16} style={{ color: "#c9ccd4" }} />
        </button>
      </div>
    </Sheet>
  );
}

/* ---------- 招待 ---------- */
function InviteSheet({ open, onClose }) {
  const [copied, setCopied] = useState(false);
  const url = "https://zep.us/play/1GZgMp";
  return (
    <Sheet open={open} onClose={onClose} className="people-sheet" label="招待">
      <SheetHead title="このマップに招待する" onClose={onClose} />
      <div className="row-list">
        <div className="invite-body">
          <p className="hint" style={{ marginBottom: 0 }}>
            リンクを知っている人は誰でも参加できます。パスワードは設定されていません。
          </p>
          <div className="copyrow">
            <input readOnly value={url} />
            <button onClick={async () => {
              try { await navigator.clipboard.writeText(url); } catch (e) {}
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}>{copied ? "コピー済" : "コピー"}</button>
          </div>
          <div className="qr" aria-label="招待QRコード" />
          <div className="note-box" style={{ marginTop: 0 }}>
            <span className="ic"><MIcon name="info" size={15} /></span>
            <span>QRコードを読み取るか、リンクを Discord などで共有してください。参加には ZEP へのログインが必要です。</span>
          </div>
          <div className="field" style={{ marginTop: 4 }}>
            <label>参加時の初期状態</label>
            <div className="set-row" style={{ padding: "10px 0", borderBottom: "1px solid #f1f2f6" }}>
              <span className="tx"><b>マイクを最初からオン</b><small>校内ではオフのままを推奨</small></span>
              <button className="tg" aria-label="マイク初期オン" />
            </div>
            <div className="set-row" style={{ padding: "10px 0", borderBottom: 0 }}>
              <span className="tx"><b>カメラを最初からオン</b><small>許可していない人が多いときはオフ</small></span>
              <button className="tg" aria-label="カメラ初期オン" />
            </div>
          </div>
          <button className="btn2 primary">招待リンクを発行</button>
        </div>
      </div>
    </Sheet>
  );
}

/* ---------- アプリ ---------- */
function AppsSheet({ open, onClose, onToast }) {
  const apps = [
    ["ホワイトボード", "全員で同じ板に描ける", "起動中"],
    ["共同ノート", "テキストを分担して書く", ""],
    ["タイマー", "発表や作業の時間を計る", ""],
    ["アンケート", "その場で意見を集める", ""],
    ["画像ボード", "資料の写真を貼って共有", ""],
  ];
  return (
    <Sheet open={open} onClose={onClose} className="people-sheet" label="アプリ">
      <SheetHead title="アプリ" count={apps.length + "件"} onClose={onClose} />
      <div className="row-list">
        {apps.map(([n, d, st]) => (
          <button className="set-row" key={n} onClick={() => onToast("「" + n + "」を開きました")}>
            <span className="lead"><MIcon name="apps" size={20} /></span>
            <span className="tx"><b>{n}</b><small>{st ? st + " ・ " + d : d}</small></span>
            <MIcon name="play" size={15} style={{ color: "#c9ccd4" }} />
          </button>
        ))}
        <div className="hint" style={{ padding: "14px 14px 24px", margin: 0 }}>同時に開けるアプリは1つまでです。</div>
      </div>
    </Sheet>
  );
}

Object.assign(window, {
  Sheet, SheetHead, ChatSheet, SettingsSheet, MenuDrawer,
  ParticipantsSheet, NoticeSheet, ProfileSheet, InviteSheet, AppsSheet,
});
