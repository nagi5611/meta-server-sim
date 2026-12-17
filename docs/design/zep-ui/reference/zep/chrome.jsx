/* zepUI再現 — chrome: rail / top bar / dock / chat / stage */
var useState = React.useState, useEffect = React.useEffect, useRef = React.useRef;

const PEOPLE = {
  kuma: { name: "クマ", img: AVATARS.kuma },
  mairuka: { name: "マイルカ", img: AVATARS.mairuka },
  garagara: { name: "ガラガラヘビ", img: AVATARS.garagara },
  kangaroo: { name: "カンガルー", img: AVATARS.kangaroo },
  me: { name: "nagi", img: AVATARS.me },
};

const DAYS = {
  "2026-12-10": "2026年12月10日 木曜日",
  "2026-12-16": "2026年12月16日 水曜日",
  "2026-12-17": "2026年12月17日 木曜日",
};

const SEED = [
  { t: "day", d: "2026-12-10" },
  { t: "msg", id: 1, who: "kuma", text: "あ", time: "21:04" },
  { t: "day", d: "2026-12-16" },
  { t: "msg", id: 2, who: "mairuka", text: "愛知医科大学", time: "13:58" },
  { t: "msg", id: 3, who: "garagara", text: "曇り空", time: "14:01" },
  { t: "msg", id: 4, who: "kangaroo", text: "トイレはどこですか？", time: "14:05" },
  { t: "msg", id: 5, who: "kangaroo", text: "漏れそうよ！決壊しちゃうわよ。", time: "14:05" },
  { t: "msg", id: 6, who: "kangaroo", text: "この辺の木陰でしちゃおう！野グソはじめて。", time: "14:06" },
];

const REACTS = ["❤️", "👍", "✔️", "👏", "🙏"];
const PICKER = ["😀","😂","🥲","😮","😍","🤔","🙌","👏","👍","🙏","🔥","✨","🎉","💡","📌","✅","❌","⏰","📚","✏️","🎯","☕","🌸","⭐","💯","🤝","😴","😭","👀","🚀","🧩","🗺️"];

/* ---------------- メタバース面 ---------------- */
function Stage() {
  return (
    <div className="stage" data-screen-label="メタバース">
      <div className="word">
        メタバース
        <small>METAVERSE</small>
      </div>
    </div>
  );
}

/* ---------------- メッセージ一覧（共有） ---------------- */
function ChatThread({ items, onReact, hint, onOpenCard }) {
  const ref = useRef(null);
  const [pick, setPick] = useState(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [items]);
  return (
    <div className="msglist" ref={ref}>
      {items.map((it) =>
        it.t === "day" ? (
          <div className="daytag" key={"d" + it.d}><span>{DAYS[it.d]}</span></div>
        ) : (
          <Message key={it.id} m={it} onReact={onReact}
            open={pick === it.id}
            toggle={() => setPick((v) => (v === it.id ? null : it.id))} />
        )
      )}
      {hint}
    </div>
  );
}

function Message({ m, onReact, open, toggle }) {
  const p = PEOPLE[m.who] || PEOPLE.me;
  const mine = m.who === "me";
  return (
    <div className={"msg" + (mine ? " mine" : "")}>
      <span className="ava"><img src={p.img} alt="" /></span>
      <div className="body">
        <div className="who">{p.name}</div>
        <div className="bubble" onClick={toggle}>{m.text}</div>
        {(m.reacts || []).length > 0 && (
          <div className="reacts">
            {m.reacts.map((r) => (
              <button key={r.e} className={r.mine ? "on" : ""} onClick={() => onReact(m.id, r.e)}>
                {r.e} <span>{r.n}</span>
              </button>
            ))}
          </div>
        )}
        <div className="meta">{m.time}</div>
        {open && (
          <div className="quick-reacts">
            {REACTS.map((e) => (
              <button key={e} onClick={() => { onReact(m.id, e); toggle(); }}>{e}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- デスクトップ：レール ---------------- */
const RAIL = [
  { k: "menu", icon: "menu", label: "メニュー" },
  { k: "sep", sep: true },
  { k: "map", icon: "map", label: "マップ", on: true },
  { k: "apps", icon: "apps", label: "アプリ" },
  { k: "chat", icon: "chat", label: "チャット" },
];

function Rail({ onMenu, onChat, onSettings, onHelp, onApps, chatOpen }) {
  const [tip, setTip] = React.useState(null);
  const B = ({ k, icon, label, on, onClick }) => (
    <button className={"zbtn" + (on ? " on" : "")} onClick={onClick}
      onMouseEnter={() => setTip(k)} onMouseLeave={() => setTip(null)} aria-label={label}>
      <MIcon name={icon} size={22} />
      {tip === k && <span className="tip">{label}</span>}
    </button>
  );
  return (
    <aside className="rail" data-screen-label="レール">
      <div className="top">
        <B k="menu" icon="menu" label="メニュー" onClick={onMenu} />
        <div className="rail-div" />
        <B k="map" icon="map" label="マップ" on onClick={() => {}} />
        <B k="apps" icon="apps" label="アプリ" onClick={onApps} />
        <B k="chat" icon="chat" label="チャット" on={chatOpen} onClick={onChat} />
      </div>
      <div className="bot">
        <B k="help" icon="info" label="ヘルプ" onClick={onHelp} />
        <B k="settings" icon="gear" label="設定" onClick={onSettings} />
        <div className="rail-div" />
        <button className="me" aria-label="マイプロフィール" onClick={onSettings}>
          <img src={AVATARS.me} alt="" />
        </button>
      </div>
    </aside>
  );
}

/* ---------------- デスクトップ：上部 ---------------- */
function DTop({ onInvite, onPlayers, onNotice }) {
  return (
    <div className="dtop" data-screen-label="上部バー">
      <button className="pill" aria-label="ロケーション" style={{ paddingRight: 4 }}>
        <span style={{ display: "flex", color: "var(--ink-40)" }}><MIcon name="map" size={20} /></span>
        <span style={{ display: "flex", color: "var(--ink-64)" }}><MIcon name="chevronUp" size={13} style={{ transform: "rotate(180deg)" }} /></span>
      </button>
      <button className="pill" aria-label="通知" onClick={onNotice} style={{ position: "relative" }}>
        <span style={{ display: "flex", color: "var(--ink-40)" }}><MIcon name="bell" size={20} /></span>
        <span className="badge" />
      </button>
      <div className="pill pill-count">
        <button className="inner" onClick={onPlayers} aria-label="参加者">
          <span className="dot-wrap"><MIcon name="people" size={20} /><span className="dot" /></span>
          <span style={{ fontSize: 12, fontWeight: 600 }}>1</span>
        </button>
        <button className="invite" onClick={onInvite}>招待</button>
      </div>
      <button className="ava" aria-label="プロフィール" onClick={onPlayers}>
        <img src={AVATARS.me} alt="" />
      </button>
    </div>
  );
}

/* ---------------- デスクトップ：ドック ---------------- */
function DDock({ mic, cam, share, onMic, onCam, onShare, onSettings, onReact }) {
  const [menu, setMenu] = React.useState(null);
  const ref = React.useRef(null);
  React.useEffect(() => {
    if (!menu) return;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setMenu(null); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [menu]);

  const Dev = ({ k, on, icon, iconOff, label, onClick }) => (
    <div className="dev">
      <button className={"dev-main" + (on ? "" : " off")} onClick={onClick} aria-label={label} aria-pressed={on}>
        <MIcon name={on ? icon : iconOff} size={22} />
      </button>
      <button className="dev-caret" onClick={() => setMenu(menu === k ? null : k)} aria-label={label + "の設定"}>
        <MIcon name="chevronUp" size={12} style={{ transform: "rotate(180deg)" }} />
      </button>
      {menu === k && (
        <div className="dmenu">
          <div className="h">{label}デバイス</div>
          {(k === "mic"
            ? ["マイク配列 (Realtek(R) Audio)", "ステレオ ミキサー", "USB Microphone"]
            : ["HP HD Camera (30c9:0008)", "Integrated Camera", "OBS Virtual Camera"]
          ).map((d, i) => (
            <button key={d} onClick={() => setMenu(null)}>
              <span style={{ width: 14, color: i === 0 ? "var(--primary)" : "transparent" }}>✓</span>{d}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="ddock" ref={ref} data-screen-label="ドック">
      <Dev k="mic" on={mic} icon="mic" iconOff="micOff" label="マイク" onClick={onMic} />
      <Dev k="cam" on={cam} icon="cam" iconOff="camOff" label="カメラ" onClick={onCam} />
      <button className={"dbtn" + (share ? " on" : "")} onClick={onShare} aria-label="画面共有">
        <span style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
          <MIcon name="screen" size={22} />
          <span className="dlabel">画面共有</span>
        </span>
      </button>
      <div className="dsep" />
      <button className="dbtn" onClick={onReact} aria-label="リアクション">
        <span style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
          <MIcon name="emoji" size={22} />
          <span className="dlabel">リアクション</span>
        </span>
      </button>
      <button className="dbtn" onClick={onSettings} aria-label="設定">
        <span style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
          <MIcon name="gear" size={22} />
          <span className="dlabel">設定</span>
        </span>
      </button>
    </div>
  );
}

/* ---------------- デスクトップ：常設チャット ---------------- */
function ChatDesk({ onClose, items, react, pickOpen, setPick, draft, setDraft, send, tab, setTab, ai, setAi }) {
  const [picker, setPicker] = React.useState(false);
  return (
    <section className="chat-desk" data-screen-label="チャット（常設）">
      <div className="chat-head">
        <b>チャット</b>
        <span className="cnt">{items.filter((i) => i.t === "msg").length}件</span>
        <span className="sp" />
        <button className="mini" aria-label="通知" title="通知"><MIcon name="bell" size={15} /></button>
        <button className="mini" aria-label="閉じる" onClick={onClose} title="閉じる"><MIcon name="close" size={15} /></button>
      </div>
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
          {[["kuma", "クマ", "あ", "21:04"], ["mairuka", "マイルカ", "愛知医科大学に行くんですか？", "13:58"], ["garagara", "ガラガラヘビ", "曇り空", "14:01"], ["kangaroo", "カンガルー", "この辺の木陰でしょ…", "14:06"]].map(([k, n, t, time]) => (
            <button className="dm-row" key={k}>
              <span className="ava"><img src={PEOPLE[k].img} alt="" /></span>
              <span className="tx"><b>{n}</b><small>{t}</small></span>
              <span className="t">{time}</span>
            </button>
          ))}
        </div>
      ) : (
        <ChatThread items={items} onReact={react} onPickOpen={pickOpen} draftHint={ai ? (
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
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        </div>
        <button className={"send" + (draft.trim() ? " ready" : "")} onClick={send} aria-label="送信">
          <MIcon name="sendUp" size={21} />
        </button>
        <button className="ico" onClick={() => setPicker((v) => !v)} aria-label="絵文字">
          <MIcon name="emoji" size={20} />
        </button>
      </div>
    </section>
  );
}

/* ---------------- モバイル：上部バー ---------------- */
function MTop({ mic, cam, onMic, onCam, onMenu, onNotice, onPeople, onProfile, onChat, unread }) {
  return (
    <header className="topbar" data-screen-label="上部バー（モバイル）">
      <div className="tb-left">
        <button className="ibtn tb-ico tb-white" onClick={onMenu} aria-label="メニュー"><MIcon name="menu" size={20} /></button>
        <div className="rtc-pill">
          <button className={mic ? "" : "muted"} onClick={onMic} aria-label="マイク"><MIcon name={mic ? "mic" : "micOff"} size={20} /></button>
          <button className={cam ? "" : "muted"} onClick={onCam} aria-label="カメラ"><MIcon name={cam ? "cam" : "camOff"} size={20} /></button>
        </div>
        <button className="ibtn tb-ico tb-white" onClick={onChat} aria-label="チャット"><MIcon name="chat" size={20} /></button>
      </div>
      <div className="tb-right">
        <button className="ibtn tb-ico tb-white" onClick={onNotice} aria-label="通知">
          <MIcon name="bell" size={20} />
          {unread > 0 && <span className="badge" />}
        </button>
        <button className="ibtn tb-count" onClick={onPeople} aria-label="参加者">
          <span className="wrap"><MIcon name="people" size={19} /><span className="dot" /></span>
          <span>1</span>
        </button>
        <button className="avatar-btn" onClick={onProfile} aria-label="プロフィール">
          <img src={AVATARS.me} alt="" />
          <span className="on-dot" />
        </button>
      </div>
    </header>
  );
}

/* ---------------- モバイル：チャットバー ---------------- */
function MChatBar({ draft, setDraft, onSend, onOpen, onPlus }) {
  return (
    <div className="chatbar" data-screen-label="チャット入力">
      <button className="ibtn ico" onClick={onPlus} aria-label="アプリ"><MIcon name="plus" size={20} /></button>
      <button className="ibtn ico" onClick={onOpen} aria-label="チャットを開く"><MIcon name="chat" size={20} /></button>
      <div className="input">
        <textarea rows={1} value={draft} placeholder="チャットを入力してください"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSend(); } }} />
      </div>
      <button className={"ibtn send" + (draft.trim() ? " ready" : "")} onClick={onSend} aria-label="送信">
        <MIcon name="sendUp" size={21} />
      </button>
      <button className="ibtn ico" onClick={onOpen} aria-label="絵文字"><MIcon name="emoji" size={20} /></button>
    </div>
  );
}

/* ---------------- スティック／ジャンプ ---------------- */
function Joystick({ onChange }) {
  const ref = React.useRef(null);
  const [knob, setKnob] = React.useState({ x: 0, y: 0 });
  const [grab, setGrab] = React.useState(false);

  const move = (e) => {
    const box = ref.current.getBoundingClientRect();
    let dx = e.clientX - (box.left + box.width / 2);
    let dy = e.clientY - (box.top + box.height / 2);
    const max = 34, len = Math.hypot(dx, dy);
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    setKnob({ x: dx, y: dy });
    onChange({ x: Math.abs(dx / max) < 0.16 ? 0 : dx / max, y: Math.abs(dy / max) < 0.16 ? 0 : dy / max });
  };
  const end = () => { setGrab(false); setKnob({ x: 0, y: 0 }); onChange({ x: 0, y: 0 }); };

  return (
    <div className="joystick" ref={ref} role="application" aria-label="移動スティック"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setGrab(true); move(e); }}
      onPointerMove={(e) => grab && move(e)}
      onPointerUp={end} onPointerCancel={end}>
      <span className={"knob" + (grab ? " grab" : "")} style={{ transform: `translate(${knob.x}px,${knob.y}px)` }} />
    </div>
  );
}

function Jump({ onJump }) {
  return (
    <button className="jump" onClick={onJump} aria-label="ジャンプ"><MIcon name="jump" size={24} /></button>
  );
}

Object.assign(window, {
  PEOPLE, SEED, REACTS, PICKER, DAYS,
  Stage, ChatThread, Message, Rail, DTop, DDock, ChatDesk, MTop, MChatBar, Joystick, Jump,
});
