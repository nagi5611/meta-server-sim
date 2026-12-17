/* zepUI再現 — app entry */
var useState = React.useState, useEffect = React.useEffect, useRef = React.useRef;

const DEFAULT = {
  micOn: false, camOn: false, share: false,
  dm: true, mention: true, join: false, sound: true, presence: true,
  quality: "高", uiScale: "標準", stick: true, anim: true,
};

const TIPS = ["ドラッグ／矢印キーで移動", "SPACE でジャンプ", "「設定」からマイクをONにできます", "ピルを押すと参加者一覧が開きます"];

function App() {
  const screenRef = useRef(null);
  const [s, setS] = useState(DEFAULT);
  const set = (k, v) => setS((p) => ({ ...p, [k]: v }));

  const [sheet, setSheet] = useState(null);
  const open = (k) => setSheet(k);
  const close = () => setSheet(null);

  const [items, setItems] = useState(SEED);
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState("all");
  const [ai, setAi] = useState(false);
  const [chatOpen, setChatOpen] = useState(true); // desktop panel
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2000);
    return () => clearTimeout(t);
  }, [toast]);

  /* 表示サイズ（サイズタグ用） */
  const [size, setSize] = useState({ w: 390, h: 700 });
  useEffect(() => {
    const el = screenRef.current;
    if (!el) return;
    const read = () => setSize({ w: Math.round(el.clientWidth), h: Math.round(el.clientHeight) });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const react = (id, e) => {
    setItems((arr) => arr.map((m) => {
      if (m.t !== "msg" || m.id !== id) return m;
      const rs = m.reacts || [];
      const hit = rs.find((r) => r.e === e);
      if (hit) {
        const next = hit.mine
          ? rs.map((r) => (r.e === e ? { ...r, n: r.n - 1, mine: false } : r)).filter((r) => r.n > 0)
          : rs.map((r) => (r.e === e ? { ...r, n: r.n + 1, mine: true } : r));
        return { ...m, reacts: next };
      }
      return { ...m, reacts: [...rs, { e, n: 1, mine: true }] };
    }));
  };

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    setItems((arr) => [...arr, { t: "msg", id: "u" + Date.now(), who: "me", text, time: pad(d.getHours()) + ":" + pad(d.getMinutes()) }]);
    setDraft("");
    setToast("メッセージを送信しました");
  };

  /* メニューからの遷移 */
  const fromMenu = (label) => {
    if (label === "マップ") close();
    else if (label === "参加者") open("people");
    else if (label === "アプリ") open("apps");
    else if (label === "招待") open("invite");
    else if (label === "設定") open("settings");
    else if (label === "通知") open("notice");
  };

  /* キーボード：Esc で閉じる */
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") setSheet(null); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, []);

  const chatProps = { items, react, draft, setDraft, send, tab, setTab, ai, setAi };

  return (
    <div className="shell">
      <header className="dshead">
        <div className="dshead-in">
          <a className="ds-brand" href="#" onClick={(e) => e.preventDefault()}>
            <img src="zep/emblem.png" alt="自然科学部" />
            <span className="tt">
              <b>zepUI再現</b>
              <span>ZEP モバイル / デスクトップ UI リファレンス</span>
            </span>
          </a>
          <div className="ds-note">
            <b>#6758ff</b> ・ Pretendard JP ・ 13/14/16px
          </div>
          <div className="ds-tools">
            <div className="seg">
              <button className="on" onClick={() => {}}>プレイ画面</button>
            </div>
          </div>
        </div>
      </header>

      <div className="frame">
        <div className="app-wrap">
          <div className="size-tag">
            <i />
            <b>{size.w} × {size.h}</b>
            <span style={{ marginLeft: 4 }}>{size.w >= 900 ? "デスクトップ" : "モバイル"}</span>
          </div>

          <div className="app" ref={screenRef}>
            <Stage />

            {/* ── デスクトップ ── */}
            <Rail
              onMenu={() => open("menu")}
              onChat={() => setChatOpen((v) => !v)}
              onSettings={() => open("settings")}
              onHelp={() => setToast(TIPS[0])}
              onApps={() => open("apps")}
              chatOpen={chatOpen}
            />
            <DTop onInvite={() => open("invite")} onPlayers={() => open("people")} onNotice={() => open("notice")} />
            {chatOpen && (
              <ChatDesk {...chatProps} onClose={() => setChatOpen(false)} />
            )}
            <DDock
              mic={s.micOn} cam={s.camOn} share={s.share}
              onMic={() => set("micOn", !s.micOn)}
              onCam={() => set("camOn", !s.camOn)}
              onShare={() => { set("share", !s.share); setToast(s.share ? "画面共有を停止しました" : "画面共有を開始しました"); }}
              onSettings={() => open("settings")}
              onReact={() => setToast("リアクションを送りました")}
            />

            {/* ── モバイル ── */}
            <MTop
              mic={s.micOn} cam={s.camOn}
              onMic={() => set("micOn", !s.micOn)}
              onCam={() => set("camOn", !s.camOn)}
              onMenu={() => open("menu")}
              onNotice={() => open("notice")}
              onPeople={() => open("people")}
              onProfile={() => open("profile")}
              onChat={() => open("chat")}
              unread={3}
            />
            {s.camOn && (
              <div className="videomini">
                <div className="inner"><img src={AVATARS.me} alt="" /></div>
                <span className="name">nagi</span>
                <span className="mic">{s.micOn ? <MIcon name="mic" size={11} color="#fff" /> : <MIcon name="micOff" size={11} />}</span>
              </div>
            )}
            {s.stick && <Joystick onChange={() => {}} />}
            <Jump onJump={() => setToast("ジャンプ")} />
            <MChatBar draft={draft} setDraft={setDraft} onSend={send} onOpen={() => open("chat")} onPlus={() => open("apps")} />

            {/* ── シート（両レイアウト共通） ── */}
            <ChatSheet open={sheet === "chat"} onClose={close} {...chatProps} />
            <SettingsSheet open={sheet === "settings"} onClose={close} s={s} set={set} />
            <MenuDrawer open={sheet === "menu"} onClose={close} onOpen={fromMenu} />
            <ParticipantsSheet open={sheet === "people"} onClose={close} />
            <NoticeSheet open={sheet === "notice"} onClose={close} />
            <ProfileSheet open={sheet === "profile"} onClose={close} s={s} set={set} />
            <InviteSheet open={sheet === "invite"} onClose={close} />
            <AppsSheet open={sheet === "apps"} onClose={close} onToast={setToast} />

            {toast && <div className="toast">{toast}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
