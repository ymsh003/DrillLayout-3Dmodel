# DrillLayout 3D Model Specification

## Purpose

A driller's tool for managing each customer's drill information and ball line-up (arsenal):

1. **Customer records.** Personal information, measurement sheets (with history) and each customer's ball arsenal live in one app, alongside a ball catalog. Drill sheets print from the same data.
2. **Layout on the ball.** The MoRich **DUAL ANGLE LAYOUT TECHNIQUE™** layout and the grip holes are drawn in 3D with the marking steps, and the USBC drilling rules are checked.

The UI is built for users who are not used to apps: four tabs, large text (16 px base) and 48 px buttons.

### Lab app (two tasks)

`index.html` is one app, **ボウリング ラボ**, with two tasks in the app bar (1 お客様・ドリル, 2 軌道予測). The oil pattern is part of 軌道予測: its screen (`#lane`) opens from the pattern on the trajectory screen (or the pattern chip in the app bar), has ‹ 軌道予測に戻る, and keeps 軌道予測 marked in the app bar. URL hashes `#drill`, `#lane`, `#ball` are remembered in localStorage:

1. **お客様・ドリル** (`#wsDrill`): the drill app described in the rest of this document, unchanged. Its styles are in `css/drill.css`, scoped to `#wsDrill`.
2. **軌道予測 › オイルパターン** (`#wsLane`, `js/lane-app.js`): choose a pattern from a visual library (a top-view heat thumbnail per pattern, group and length chips, search, sort by name / length / volume / ratio), type one in, or import CSV / JSON / PDF sheets; save your own. Shows stat chips (length, volume, ratio, difficulty score), the 3D lane, one cross-section per program zone, the lengthwise profile and the load table.
3. **軌道予測** (`#wsBall`, `js/ball-app.js`): the bowler (hand, style cards, a speed × rev-rate map with a draggable dot, axis rotation and tilt drawn on a ball, accuracy), the ball (a standard ball from RG / differential / PIN–PAP, or one of the chosen customer's arsenal balls with its **drilled** inertia tensor, CG offset, PAP and grip centre from `Evaluate.core`), the pattern and who bowled on the lane before (carry-down: the bowler's own shots plus any number of other bowlers — hand, style or a plastic spare ball, shots — with presets up to a 4-bowler league session; they take turns). Outputs: expected strike rate (ring), pocket diagram, entry angle against the 4–6° band, breakpoint, hook boards, skid / hook / roll bar, a top view with draggable laydown and target, the strike rate of every laydown, the 3D shot, a top view of the oil the session moved (red = taken, blue = laid down) with the other bowlers' lines, and calibration against real shots.

Layout (`css/lab.css`, `js/shell.js`):

- **PC (wider than 1100 px)**: two columns. The left column (pattern library, or the trajectory inputs) scrolls on its own, so the results stay in view while values change. The trajectory inputs have jump tabs (A / B / C) that mark the section in view. A pattern has jump links (3D, cross-sections, lengthwise, load table). Shortcuts: Alt+0/1/2 go home and to the two tasks; "/" searches the pattern library.
- **Tablet and phone (1100 px and narrower)**: one part of a workspace at a time, with sub-tabs under the app bar. Oil pattern: パターンを選ぶ / 油を見る; choosing a pattern shows it. Trajectory: 結果 / おすすめ / A ボウラー / B ボール / C レーン. While an input tab is open, a one-line result strip (strike rate, entry angle, breakpoint, "計算中…") stays on top and opens the results.
- **3D views** (`js/gestures.js`, shared): the drill ball turns like a trackball, at a speed matched to the ball's size on screen, so the surface follows the finger; a pinch or the wheel zooms; a double tap or double click returns to the start view. On the lane views a sideways swipe turns the lane while an up-down swipe still scrolls the page; two fingers tilt (moving together) and zoom (pinching). Under each lane view a bar says in a few words what the gestures do and has −, ＋ and ↺ buttons (36 px) that do the same with one tap (WCAG 2.2 SC 2.5.1 Pointer Gestures, 2.5.7 Dragging Movements, 2.5.8 Target Size); on the drill ball the buttons sit over the view at the top right.
- **Flow and amount of information** (NN/g progressive disclosure and "Aesthetic and Minimalist Design"; Apple HIG tab bars and onboarding): each screen ends in one green next step (お客様 → メジャーシートへ → ボールを選ぶ → レイアウトを決める; パターン → 軌道を見る). A customer who already has a name opens as a one-line summary with the next step; the form is folded under お客様情報を直す. A pattern shows three figures (length and volume, ratio, difficulty) and the machine as a line under the name; the lengthwise card shows two figures, the rest under 前・中・後の数値. The chart legend is HTML above the chart. The friction chart along the shot was removed (it did not say anything a shop can act on). The release and spot handles on the top view say under the view that they can be dragged. 
- **Sign-in** (`#login`, `js/auth.js`, `js/gate.js`): the first screen. Nothing else opens until someone signs in; every route (hash, tab, Alt+key) is sent to `#login` by the shell. First run on a device: 「はじめに」 registers the shop name and the first account, a 管理者 (password ≥ 8 characters). Afterwards: choose who you are from the account list (big name buttons), type the password, サインイン. Wrong password → 「パスワードが違います」; five in a row lock that account for 30 s. Forgotten password: a master resets it. The session lives in sessionStorage (closing the tab signs out) and ends after the shop's idle time (30 min by default, 5–240) without input; signing out also clears the open customer so the next person does not see it. The app bar shows who is signed in (initial, name, role) and opens the settings menu, which now starts with アカウント: name and shop, 管理画面 (masters), パスワードを変える, サインアウト, and サインインしたら開く画面 (お客様と作業を選ぶ = home, default / 前回の続き = the last workspace).
- **Roles**: 管理者 (master) and スタッフ (general). Staff do the daily work — register and edit customers, measure sheets, drilling, trajectory, recommendation, printing. Only masters (`LabAuth.MASTER_ONLY`): add / stop / remove accounts, change roles, reset passwords; shop settings (name, idle time); delete a customer; delete a ball registered by the shop; export all data; import or replace data; read the operation log. The rule is enforced twice: screens leave the buttons out for staff (お客様の削除は管理者だけができます in their place), and the store itself (`createStore(…, {guard})`) refuses `removeCustomer`, `removeBall`, `exportJson`, `importJson` without the permission, so a script on the page cannot bypass the screen. The empty record left by 「＋ 新しいお客様」 is still tidied away for staff (`{blank: true}`). The last active master can be neither demoted, stopped nor removed, and nobody stops or removes themself.
- **Admin** (`#admin`, masters only; others are sent home): accounts table (role select, last sign-in, パスワード再設定 inline, 停止 / 再開, 削除 with a second press within 4 s), アカウントを追加 (name, role, first password: staff ≥ 4, master ≥ 8), the permission list, 店舗の設定, データの保存・移動 (export / import, moved here from the customer list), and 操作の記録 (sign-ins, lockouts, account changes, deletions, exports, imports; last 500).
- **Security limits**: accounts live on the device (localStorage `lab.auth.v1`). Passwords are stored only as PBKDF2-SHA-256 hashes, 210,000 iterations with a 16-byte random salt (OWASP Password Storage Cheat Sheet), compared in constant time; the page refuses to sign in where WebCrypto is unavailable (plain http). This separates the people who share one shop device and keeps staff from deleting or exporting by mistake. It does not stop someone who can open the browser's developer tools on that device, and the customer data itself is not encrypted. A distributed multi-shop deployment needs a server that holds accounts and data and checks the same permission names (`users.manage`, `customers.delete`, `data.export` …) on every request; the screens are written against `LabGate.can(permission)` so they need no change for that.
- **Home** (`#home`, `js/home.js`), the screen after sign-in. Every item appears once: who is signed in is only the app-bar account button, and the app bar's customer / pattern chips are hidden on this page because it shows both itself. **お客様**: heading with ＋ 新しいお客様 (opens the empty customer form), a search (from two customers on), and the eight customers touched last (name, kana, date) or every match; the chosen one is marked (`aria-pressed`), pressing it again lets go of it. **作業**: two task cards side by side on a PC (one column on a phone), numbered 1 / 2 as in the app bar; the whole heading opens the task (お客様・ドリル「手を測り、ボールを選んで穴の位置を決めます」; 軌道予測「オイルの上でボールがどう曲がるかを計算し、合うボールとラインを探します」). Under it what the task holds now and only the screens that are not its first screen: お客様・ドリル — the chosen customer's balls and the one open, メジャーシート / ボール (hidden with 「お客様を選ぶと、メジャーシートとボールを開けます」 while no customer is chosen); 軌道予測 — パターン (thumbnail, name, length), 結果, おすすめ when fresh, パターンを変える / おすすめ. Removed as duplicates: the greeting, 選ばずに進む, お客様一覧 (the list is above), the お客様 row of the drill card, 結果 (the task's own first screen), step numbers ①② (they clashed with the task numbers) and the D / T letters. 見本のデータで試す only while there is no customer. Alt+0 goes home, Alt+1–2 to the tasks; the brand also links home.
- **Settings menu** (≡ in the app bar, a modal `<dialog>`; Esc or a tap outside closes it): 画面の色, and 計算の根拠 folded away.
- **Wording**: explanatory notes were removed; a screen keeps only labels, values, warnings and errors.
- **Colour themes** (`css/themes.css`): ダーク (default), ネイビー, ライト (bright shops; positive polarity) and 高コントラスト (black, 2 px borders). Chosen in the settings menu, saved per device in `lab.theme` and applied by an inline script before first paint (`?theme=` previews). Every theme passes axe colour-contrast on all screens and a scan of every text node, SVG text and open folded sections included (≥ 4.5:1, large text ≥ 3:1). Canvas labels drawn over wood or oil (distance marks, pattern length on the 3D lane) have a dark outline; the GC mark on the light sheet is dark amber. Data colours (oil, trajectory phases, pins) are not themed, and the 3D viewport stays dark in the light theme so its markers keep their colours.
- **Wide screens** (≥ 1200 px): the layout tab puts the 3D view (sticky, full height) beside the inputs; other drill tabs are a centred 760 px column. Sideways-scrolling chip rows fade at the right edge while more is off-screen.
- **Accessibility and ergonomics** (WCAG 2.2 AA, checked with axe-core on every screen at phone and PC size; Apple HIG "Layout" 44 pt hit regions): text contrast at least 4.5:1 (`--faint` #909dae; the roll segment #d81b3c); on touch screens every control is at least 44 px, or its hit area is widened past the drawn mark (top-view handles r 22, ⓘ 説明, pitch-cross arms grow outward only); checkboxes 24 px with the whole label as target. The top-view handles are `role="slider"` with value, range and text (↑↓ move 0.5 board); the zone strip is a focusable scroll region. Every Tab stop shows a focus ring. A busy result says so in words (計算中…, 最初の計算をしています) instead of fading, which would drop the contrast.
- **Responsiveness**: the line search, the other bowlers' aim and the carry-down run in Web Workers (`js/sim-worker.js`, the same `lane-sim.js`/`ball-motion.js`; up to 4 at once, the 18 release positions in parallel). A drag still computes one shot on the page for direct feedback; the spread and expected strike rate follow from a worker. If a worker cannot start (file://, sandbox), the same calls run on the page between paints, with the same results. The 3D lane of the trajectory screen is drawn only when on screen. Measured on a 4× slowed CPU: first result 28 s → 4.6 s, longest blocked moment 3.7 s → 0.35 s.
- **Input and failure handling**: hand-entered pattern lengths outside 1–60 ft are refused with a message and the length comes from the load table; load distances outside the lane are cut to 0–60 ft and said; an empty load table shows what to do and "–" for length, ratio and difficulty (a dry lane has none). A save that fails (storage full, private browsing) is said at once on any screen, with where to export.
- **Evidence for on-screen targets**: entry angle 4–6° and pocket offset 2–3 in come from the USBC Pin Carry Study (2009) table used for the strike rate (about 90 % or more at 4° and 6°); drill angle 10–90°, VAL angle 20–70° and pin out ≥ 1½″ are the limits of the Dual Angle Layout Technique (Pinel/MoRich) and are labelled so; the PAP horizontal range has no primary source and shows no warning. The validation note states the measured gap honestly (breakpoint 5–6 boards outside Rule of 31 over 169 patterns). Library sources are shown in Japanese.
- **Wording**: the bowling terms used at the lanes (ボウラー, リリース, スパット, ブレイク, メンテ直後, オイル, フォワード／リバース, マシン). Explanations stay short; longer ones sit under ⓘ 説明.
- **Phone (760 px and narrower)**: the workspace switch is a bottom tab bar (icons, within thumb reach, safe-area aware). The app bar keeps the brand and the current customer and pattern. Filters are one swipeable row each; the library is a list. Explanations are folded under an ⓘ 説明 button on each card. The result header shows ring, pocket and entry angle in one row.

**おすすめ (recommendation, `js/recommend.js`, card `#cardRec`)**: works backwards from the pattern to a ball and a line. Candidates are the chosen customer's drilled balls (up to 6) and up to six balls of the **current catalogs**: maker-page balls with published RG / differential that are reactive, released since 2024-01-01, sold by a Japanese distributor (an official Japanese name exists), and placed on their maker's strength chart (`js/data/cover-strength.js`, copies in `research_notes/cover_strength/`): Storm *Core & Cover Strength Chart* (2026-12-08; 36 covers and 39 cores in one order each — a Storm ball's strength is the mean of its cover's and its core's place), Roto Grip *Cover & Core Strength Chart* (2026-07-27; covers ranked within solid / hybrid / pearl; its cores are listed by how early they read, so only the cover counts), and 900 Global's Reserve Blend number ("The RB number indicates the relative strength of the coverstock within the 900 Global lineup", RB82–94). The charts are posted by ハイスポーツ on its コア・カバーストック一覧 page. Each maker's scale is its own, so strengths are spread 0–1 over each brand's current balls (1 = the brand's strongest current ball). The pattern asks for a strength from its oil: (mL − 18) / 12, +0.1 for 43 ft and longer, −0.1 for 35 ft and shorter (Kegel, *Length vs. Volume*), clipped to 0–1; the catalog balls closest to it are taken (one of each model, at most three of a brand). Hammer and the other Sunbridge brands have no chart that could be read (Brunswick's *Ball Motion Comparison Chart* places whole balls on oil × shape, as pictures), so their balls are not picked and not weighted. The four typical strengths (強い RG 2.48 / Diff .052 / PIN–PAP 4″ / ソリッド; 中くらい 2.50 / .042 / 4½″; 弱め 2.55 / .028 / 5½″ / ポリッシュ; ウレタン 2.60 / .016 / 6″) are used only when no catalog ball qualifies. Dry-lane friction of a charted ball comes from its cover's place: 0.15 + 0.09 × place (urethane 0.13 + 0.03 × place), −0.02 for a polished / gloss / Power Edge / compound finish. For each, the same `bestLines` as the line search aims laydowns 3, 7 … 35 and then ±2 boards around the best, on the lane as it is now (carry-down included), with the bowler's speed, revs, axis and accuracy, in the workers (about 15–20 s on a PC). Ranked by expected strike rate × (1 + the width of the unbroken run of laydowns within 80 % of the best / 200, up to 12 boards) × (0.9 + 0.2 × how well the ball's strength fits the pattern, 1 − |place − asked|); balls without a chart are not weighted. Each row shows the chart places (e.g. 「カバー GI-26（Storm の表で 36 種中 7 番目）・コア Catalyst（39 種中 13 番目）・パターンとの合い方 100%」). Each result gives スライド足 (release + 5 boards: most bowlers release 4–8 boards outside the sliding foot, Kegel), リリース, スパット, ブレイク (board, ft), 入射角 and 許容範囲, with typical-strength results naming the nearest maker-catalog balls of the Japanese distributors (RG/Diff at 15 lb). "このボールとラインで見る" opens the result with that ball and line. Reasons for the first place are generated from the result and cite their source: Rule of 31 (Kegel Training Center; not applied past 46 ft), pattern length (Kegel, *Length vs. Volume*), low-flare balls for short and long patterns (Kegel, *The Long and the Short of It*), ratio under 3:1 (Bowling This Month, *Four Variables*). For the PBA animal patterns the USBC *PBA Experience* flyer (2012) and the USBC videos are shown, and the simulated breakpoint is compared with the boards a player gives (e.g. on Shark the simulation's breakpoint lies outside Belmonte's 14–15 board; this is said, with the note that the flyer is about the 2012 patterns and the simulation assumes a flat lane). It is labelled as a physics calculation, not a trained AI. Sources and quotes: `research_notes/pattern_reviews/README.md`; the notes are `js/data/pattern-notes.js`.

- **Progress** (`#recBusy`): four steps (ボールを選ぶ ✓ → リリース位置ごとに計算 → よい所の周りを細かく → 軌道を描く), the current one pulsing (still under `prefers-reduced-motion`), a bar (`role="progressbar"`, coarse search 70 %, refining 25 %, paths 5 %), the percentage and a sentence saying what is being computed, and one chip per ball that fills underneath as its laydowns finish and gets ✓ when done. Screen readers hear only the step changes (`aria-live` on a hidden line), not every percent.
- **Replay on the 3D lane** (立って見た軌道, ▶ 再生 / ▶ スロー（1/4））: the lane is drawn once and kept; each frame lays it down again with the path so far, coloured by phase, and the ball (8.5 in, sized by the camera) at the sample whose time has come (samples carry t, 5 ms apart), with distance, speed and phase (スキッド / フック / ロール) beside the buttons; at the end the full shot comes back with the time to the pins and the speed there.
- **Paths of the top four** (`laneSvg`): the lane from the bowler's view (foul line at the bottom, the ten pins at the top: 12 in apart, rows 10.39 in apart, headpin on board 20), the oil of the lane as computed (carry-down included), arrows at 15 ft, dots at 7 ft, the end of the oil, each ball's best shot (`simulate` with the path; samples carry their time t, 5 ms apart) in its own colour and dash (orange solid, pink dashed, white dotted, green dash-dot; the cards' numbers carry the same colour) and its breakpoint as a ring; a legend under it. ▶ 転がして見る rolls the four balls along their paths in real time; it plays once when the result arrives unless reduced motion is asked for. On a PC the lane sits beside the cards (sticky); on a phone above them, 200 px wide.
- **レイアウトを比べる** (catalog balls, i.e. balls not yet bought; `#recLay`): the ball drilled for the chosen customer (measure sheet PAP; the standard hand when none is chosen) in nine dual-angle layouts — drill angle 30 / 50 / 70° × PIN–PAP 3 / 4½ / 6″, VAL 45°, 15 lb — through the same layout model as the drill workspace (`Evaluate.core`: drilled RG / differential, the PAP and grip centre), then thrown from the ball's best laydown on this pattern: the aim into the pocket is searched again for each layout (`aimAt`), then the path and the expected strike rate. A table sorted by strike rate gives the layout, drilled RG / Diff, the spot needed, breakpoint (board, ft, with a short–long marker across the nine), hook (boards, small–large marker), entry angle and strike rate; the best row is tinted. When the nine differ by less than 3 points it says so and to choose by breakpoint and hook instead. 予定に加える adds the ball to the customer's arsenal as 予定 with that layout (status planned, 15 lb). On a phone each row is a card. In the model the layout moves the strike rate by a few points only (e.g. Wicked Gremlin on Shark 73–76 %, breakpoint 42–46 ft), which the page states rather than hiding.

The physics is `ball-motion.js` on `lane-sim.js` (rigid ball, RK4, regularised Coulomb friction that falls with oil, flare, oil rings, carry-down); its validation is in `research_notes/軌道シミュレーションによる検証/` and `OIL_PATTERN_DIFFICULTY.md`.

Oil on the lane (`oilGrid`, used by the 3D lane, the zone cross-sections, the lengthwise ratios and the trajectory): for Kegel machines the two-brush model of C. G. Hooper, *Mathematical modelling of the application of lane conditioner to a Tenpin bowling lane*, Proc IMechE Part P (2023), doi:10.1177/17543371231217021 (transfer brush and buffer brush ODEs, k0 0.060, k1 12.796 /m, k2 0.312 /m, k3 0.091, three lanes to steady state; the brush rates per metre scale with 12 ips / the machine speed of each screen, buff-only screens included, so a fast stretch gets less oil per foot); for Brunswick a light buffer-brush blend. Per board the total is the load table's.

Carry-down (`lane-sim.js` coverstock film, `ball-motion.js` `wearShot` / `wearMulti`): the ball's oil ring moves 20 % of the way to the lane's oil per revolution (a dry surface takes up at most 20 units; the film soaks into the cover at 1 /s, not for plastic spare balls) and the lane gains or loses the same mass under the contact, so oil is lifted in the front and laid down further on and past the pattern end; there μ falls with the oil, so later balls skid further. Calibrated to Kegel's *Breakdown and Carrydown – Then and Now* (saturation within 8–16 ft; about half of the front oil gone after a 15-game league session) and to Kegel's EBT tape on Turnpike (*Oil Pattern Breakdown and Carrydown – by the numbers*: the front keeps most of its oil, the mid lane and back end deplete), with Harry's path still at RMS 1.03 in (κ 0.2); see `research_notes/オイルモデルの経験則との照合/`. `window.ProShop.current()` / `onChange()` (manager.js) and `window.LaneApp` connect the workspaces.

The app also computes the grip center (`GC`) for a downstream drilling-hole model.

```text
Drilling Angle × PIN–PAP distance × VAL Angle
```

The downstream drilling model's center point `C` is set to the calculated `GC`.

Verification against primary sources (MoRich, USBC) and against rigid-body physics is in [`docs/VERIFICATION.md`](docs/VERIFICATION.md).

## Deliverables

| File | Role |
|---|---|
| `index.html` | Lab app shell: drill, oil pattern and trajectory workspaces (no build step; open the file directly) |
| `css/drill.css`, `css/lab.css` | Drill workspace styles (scoped to `#wsDrill`); shell, oil pattern and trajectory styles |
| `js/shell.js` | Workspace switch, app-bar chips (customer, pattern) |
| `js/lane-app.js` | Oil pattern workspace: library gallery, manual entry, import, saving, 3D lane, zones, lengthwise profile (`LaneApp`) |
| `js/ball-app.js` | Trajectory workspace (`BallApp`) |
| `ball-motion.js`, `lane-sim.js` | Ball motion on an oiled lane (rigid body, friction from oil, carry-down) |
| `kegel-patterns.js`, `oil-pattern-difficulty.js`, `pdf-import.js`, `vendor/` | Pattern library, difficulty score, PDF sheet reader (pdf.js, Tesseract) |
| `js/layout-core.js` | Pure geometry and physics (no DOM). Works as a browser global `DrillLayout` or as a CommonJS module |
| `js/drill-physics.js` | Drilled mass properties: gripping holes → RG / differential / PIN′ / PSA′ / static weights, USBC hole and balance checks (`DrillPhysics`) |
| `js/evaluate.js` | `core(state)`: layout → principal axes → drilled holes and mass properties; the shared designer defaults (`Evaluate`) |
| `js/fit-stats.js` | Fit records → starting point for a new customer: span (E-G) and grip angle of this shop's good fits by grip style and hand length (`FitStats`) |
| `js/store.js` | Pro-shop data store: customers, measurement sheets, ball catalog (with per-weight specs), arsenal. Browser localStorage only, plus JSON export/import (`ProStore`) |
| `js/app.js` | Layout designer: UI, 3D view (canvas, orthographic, trackball), 2D layout map, hole table, marking plan and USBC checks. Exposes `window.DesignerAPI` |
| `js/manager.js` | Customer / measurement-sheet card, ball-catalog picker, arsenal cards, drill and measure sheet printing (inside the designer's layout) |
| `tests/*.test.js` | `node --test tests/*.test.js` |
| `docs/VERIFICATION.md` | Verification report (Japanese) |
| `docs/BALL-SPECS.md` | USBC ball, drilling and balance specifications and how each is handled (Japanese) |
| `docs/PROSHOP-GUIDE.md` | Management workflow, data model, privacy, and the information still needed (Japanese) |
| `docs/FIELD-IMPROVEMENTS.md` | Field problems, new primary sources, drilled-RG and friction models, calibration and validation (Japanese) |

## Coordinate Model

- The ball is a sphere. Radius `R = C / 2π`, where the circumference `C` defaults to **27.00 in** (diameter 8.594 in). Layout scales such as the Pro Sect and the MoRich tables assume this. USBC allows a diameter of 8.500–8.595 in.
- All distances are surface arc lengths in inches. Points are unit vectors from the ball center.
- **Ball frame:** PIN = `+Z`. The pin→PSA baseline (asymmetric) or pin→CG baseline (symmetric) leaves the pin toward `+X`.
- Angles on the surface are measured in the tangent plane, **viewed from outside the ball**.

## Ball References

| Mark | Definition | Source |
|---|---|---|
| PIN | One end of the low-RG axis (within 1 in of the pin) | USBC, MoRich |
| PSA | High-RG axis. Orthogonal to the low-RG axis, so it lies **90° = ¼ circumference (6¾ in) from the PIN** | USBC; MoRich table 90° row |
| MB mark | Marker on the pin–PSA great circle. Its distance is configurable; default = PSA. The true high-RG axis may lie anywhere within 1.5 in of it | USBC ESM |
| CG | Static-imbalance mark. Entered as pin-out distance plus (asymmetric only) its angle from the pin→PSA line | USBC (CG must be marked) |

Symmetric cores have **no PSA before drilling** (MoRich). Their baseline is pin→CG. MoRich assumes a pin-out of at least 1½ in, and the app warns below that.

**Mark tolerance.** The layout is constructed from the marks, as a driller does. Inertia and the drilled mass properties use the axes from `L.trueAxes(...)`; the app passes zero mark error (the mark-error inputs and the tolerance sweep were removed). All specifications and how the app uses them are listed in [`docs/BALL-SPECS.md`](docs/BALL-SPECS.md).

The 3D core is a visual model. It is oriented from the principal-axis frame: core axis = PIN (low), and the wing plane is perpendicular to the PSA (high).

Bench measurements can be entered as three distances: `L.cgAngleFromDistances(pinToCg, pinToMb, cgToMb, R)` gives the CG angle at the PIN from the PIN→MB line (spherical law of cosines; NaN if the three distances do not form a triangle), and `L.cgToMbDistance` is the inverse. The side (left/right of the PIN→MB line with MB up) gives the sign.

## Dual Angle Construction (reverse, as performed by a driller)

`s = +1` for right-handed bowlers, `−1` for left-handed. The left-handed construction is the exact mirror image.

1. **Baseline:** tangent at PIN toward the PSA (asymmetric) or the CG (symmetric).
2. **Drilling angle** (vertex PIN): pin→PAP tangent = baseline rotated by `s × drill` (counter-clockwise from outside for RH). MoRich effective range: 10°–90°.
3. **PAP:** walk `pinPap` inches along the pin→PAP great circle.
4. **VAL angle** (vertex PAP): VAL up-ray = PAP→PIN tangent rotated by `−s × val`. MoRich effective range: 20°–~70°.
5. **GC:** from PAP, walk `papVertical` *down* the VAL to the midline foot. Then walk `papHorizontal` along the midline (the great circle ⟂ VAL) toward the grip: direction `s · n`, where `n = PAP × VALup`.
6. **Grip frame at GC:** `up` = pole of the midline (the VAL and the grip centerline both pass through it). `right = up × outward`.

The angle sum (drill + VAL) should be 30°–160° (MoRich).

### PAP notation

`5 → × ½ ↑` means: from GC, 5 in along the midline toward the bowler's dominant side, then ½ in up along the perpendicular great circle (toward the fingers). In inputs, horizontal > 0 means toward the dominant side and vertical > 0 means up. Any point's grip coordinates are measured the same way (`measureInGrip`).

## Integration Contract

```js
const L = require("./js/layout-core.js");      // or window.DrillLayout
const R = L.radiusFromCircumference(27);
const marks = L.createBallMarks({ coreType: "asymmetric", radius: R, pinToCg: 3, cgAngleDeg: 30 });
const out = L.calculateDualAngleLayout({
  handedness: "right",            // "right" | "left"
  drillAngleDeg: 50,
  pinPapInches: 4.5,
  valAngleDeg: 45,
  papHorizontalInches: 5,
  papVerticalInches: 0.5,
  coreType: "asymmetric",         // "symmetric" | "asymmetric"
  radius: R,
  pin: marks.pin, cg: marks.cg, psa: marks.psa, mb: marks.mb
});
// out.pin, out.cg, out.mb, out.psa, out.virtualMb (always null), out.pap,
// out.valAxis {up, normal}, out.midlineFoot, out.gripCenter, out.gripFrame,
// out.derived {pinToPap, pinToGc, psaToPap, cgToPap, pinBuffer, pinInGrip, …,
//              drillAngleMeasured, valAngleMeasured}, out.warnings[]
const C = L.vec.scale(out.gripCenter, R);      // drilling model: C = GC (inches, ball frame)
```

## Physics Module

- `principalMoments({rgLow, differential, intermediateDifferential})`. USBC definitions: total diff = high − low; intermediate diff = high − intermediate.
- `principalFrame` / `trueAxes`: the ball's principal axes from the marks.
- Flare, spin-axis migration and the lane simulation were removed in December 2026 (accuracy not good enough to show to customers). The app shows inputs, maker values and geometry only.

## Drilled Ball (`js/drill-physics.js`)

```js
const D = require("./js/drill-physics.js");
const d = D.drilledProperties({
  layout: out, frame: L.principalFrame(out.pin, out.psa),
  rgLow: 2.49, differential: 0.05, intermediateDifferential: 0.016,
  weightLb: 15, topWeightOz: 2.5, densityGcc: 1.0,
  grip: MeasureSheet.gripSpec(sheet, { bowlingStyle: "oneHand" })   // js/measure.js
});
// d.before / d.after {low, mid, high, diff, intDiff, rgPap}, d.frame {low=PIN′, high=PSA′},
// d.staticWeights {top, side (+ = PAP side), finger (+ = fingers)} oz, d.inertia (oz·in², about CG),
// d.cgOffset (in), d.holes, d.warnings
```

Holes come from a measure sheet (`js/measure.js`, `MeasureSheet.gripSpec`), with the definitions of the original measure sheet:

- span = straight distance from the thumb's inner-diameter edge to the finger opening's edge (grip outer diameter, or the bare diameter without a grip), the two edges facing each other; ring span = main span + ring offset;
- bridge = shortest distance between the two finger openings;
- the grip center lies midway along the main span; without a thumb hole (thumbless, or two-handed without the thumb) the finger centers sit at their reference-line offsets.

Finger positions are solved on the sphere (bisection) so these distances hold exactly for either hand. Each hole is drilled at its outer diameter (grip outer / thumb-solid outer / bare diameter) and depth; a finger grip (1 5/8″) or thumb solid (2 5/8″) puts back the annulus between its inner and outer diameter at 1.15 g/cm³ (cut at the hole depth). Pitch (in) tilts the axis by asin(pitch / R): forward (+) toward the palm (thumb: toward GC, fingers: toward the thumb), lateral (+) toward the handed side. The default density of 1.0 g/cm³ reproduces the USBC balance-hole data. The old `{spanMiddle, fingerDia, …}` grip object is still accepted.

## Inch Display

Mixed fractions rounded to 1/16 in (`4 1/2″`, `2 13/16″`); `formatInches(v, {den: 64})` gives 1/64 for measure-sheet## UI Summary

Mobile first. The palette and component CSS come from the first version (`534f65e`); the layout is a single column (max 760 px).

- **Navigation** (`js/sheet-ui.js`, `UIShell.go(tab)`): the customer page is the home (list, search, new customer, customer info, backup). Choosing a customer opens three tabs: メジャー, ボール, モデル. `go()` returns to the home when no customer is chosen; the header has 「‹ 一覧」 and 「お客様情報」.
  - Each tab is one vertical scroll ending in a "次へ" button.
  - The last tab is kept in `sessionStorage`.
- **Measure sheet** (`#measureSheet`): laid out like the shop's paper form (P1).
  - Positions are computed from the paper width (`geometry(W)` in `js/sheet-ui.js`) so no two boxes overlap from W = 260 px up. The Playwright check tests this.
  - Per hole: a pitch cross with four arrows. The arrow points where the hole bottom points, and the value sits in that arrow's arm. A tap steps 1/16″ that way (through zero).
  - Finger forward = ↓ (toward the thumb); thumb forward = ↑; lateral + = toward the bowler's hand (→ for a right-hander).
  - On the form: hole size in each circle, depth, bridge (arrow between the openings), spans (arrows to the thumb), thumb solid, thumb depth, thumb offset.
  - Cards per hole: exact pitch, grip type (picture tiles), grip inner and outer (bare diameter for "none"), grip inner-shape lift (edge to grip), thumb solid, thumb inner, thumb offset, oval (thumb), double drill.
  - Grip types (`MeasureSheet.GRIP_TYPES`): oval (Perfect Oval, lift 0), semi (Semi-Super Bump, 1/32″), tip (Power Lift, 1/32″), powerNub (Power Nub, 1/64″), none (bare). `GRIP_ALIASES` maps older values (powerOval → oval, rubberSheet → none). `gripProfile(type, innerDia, ex, n)` gives the inner opening in the hole plane (x toward the handed side, y toward the fingertips; gripping side −y): oval = ellipse of equal area, x semi-axis ×(1 + 0.06·ex); semi = cos² bump of height lift·ex over ±0.9 rad; tip = chord at y = −(r − lift·ex); nub = three cos² bumps at 0, ±0.42 rad. The sheet diagram, the card section and the 3D insert (inner wall and rim, feature panels highlighted) draw it with ex = 3; mass properties keep the round inner diameter.
  - Top row: span measuring mode (`spanMode`).
  - Left-handed mirrors the finger columns and the lateral directions. A thumbless sheet shows the no-thumb offsets instead of the spans and thumb.
- **Thumb offset** (`thumbOffset`, ±1″, 1/16″): the spans are laid out from the centerline thumb, then the thumb alone moves sideways (+ = toward the handed side). The fingers stay.
- **Span mode** (`spanMode` e2g / e2e; default e2g, as a measuring ball reads it — stored sheets keep their value). Badges show the E-E to drill and the wall subtracted (e2g), or E-G and the wall added plus a warning (e2e). Finger edge radius: e2e = opening (drillDia/2); e2g = `gripEdge` = innerDia/2 − lift (the inner shape stands in on the gripping side, moving the pad away from the thumb). `MeasureSheet.GRIP_TYPES[].lift` holds estimates; `<finger>GripLift` overrides (−1 = from the shape). The layout uses the selected mode; `span` carries both (`span.e2e`, `span.e2g`).
- **Hole shapes** (`holeSizing().sections`): `[{from, to, shapes:[{cx, cy, r, ax, ay, bx, by}]}]` in hole-plane inches (x = handed side, y = up the sheet). A shape is a slot: points within r of the segment (cx+ax, cy+ay)–(cx+bx, cy+by). The same description drives mass (`DrillPhysics.gridMassProps`, 40×40 grid × 24 z-steps clipped to the sphere; within 3% of exact for round holes), span edges (`supportOf`), the 3D cavities (`app.js` `cavityPanels`) and the card section SVG. `sectionsIn` = "insert" (inside the insert bore; bore by `holeMassProps`, put-back = bore − sections) or "ball".
- **Double drill / 段掘り** (`<hole>Dd` yes/no, `DdCount` 2–4, `DdAlign` bottom/center/top, `Dd{1..3}Depth`, `Dd{2..4}Delta`). Every bit goes from the surface to its own depth; the last to the hole depth. Bit i = d + Δ_i. bottom: cy = r_i − r_1 (lower edge fixed, stepped), top: cy = r_1 − r_i, center: 0. The section at each depth is the union of the bits reaching it. The opening (span) is bit 1.
- **Oval thumb** (`thumbOval`, `thumbOvalMm` W, `thumbOvalAngle` α from the horizontal, `thumbOvalSide` both/back/front, `thumbOvalDepth` −1 = full). Pilot = thumb inner; the bit is moved as an end mill from the pilot center: both = ±W/2 along α, back/front = W to one end. Table move per end Z = W/2 or W, X = Z cos α, Y = Z sin α, passes ≤ .030″ (Jayhawk Oval Maker II; Ebonite chart 20°/.120″ → X .113, Y .041). Shape = slot of radius d/2 along the cut.
- **Grip center** (`DrillPhysics.gripCenterOf`): grip line = thumb-hole center → midpoint of the middle and ring holes (`gcFingers: "all"` adds the pinky); GC = its midpoint. Without a thumb hole, GC = bridge center. `gripHolesFromSheet` lays the holes out, then rotates them rigidly (`frameMap`) so the defined GC and grip line land on the layout's GC and centerline. An offset thumb therefore tilts the grip line and moves the GC.
- **Fit records** (`js/fit-stats.js`, `FitStats`): sheets carry `gripStyle`, `handLengthMm` (AIST L02) and `fit` ("" / good / long / short; a new sheet starts ""). `records()` takes good fits; `estimate()` gives median/range per grip style from 3 records, or a least-squares line on hand length (estimate ± residual SD, r) from 5 records with a hand length. Spans are the middle-finger E-G as measured; angles are on a 27″ ball. `thumbFlex` ("150"/"135"/"105"/"90"/"75", the thumb flexibility columns of the Taylor / Jayhawk thumb angle conversion pitch chart) → `chartThumbPitch(span, flex)`: zero pitch at 4 3/8, 4 1/4, 4 1/8, 4, 3 7/8″, then 1/16″ of thumb pitch per 1/8″ of span (+ forward, rounded to 1/16″, `inChart` for the chart's 7/8 R … 15/16 F range). The rule keeps the angle between the span line and the thumb hole constant (see docs/MEASURING-EVIDENCE.md).
- **Grip angle** (`DrillPhysics.gripAngles`): per finger `{deg, flat}` = angle between the thumb and finger hole axes, and the same without pitch (central angle of the centers). Forward pitch raises it by ≈ asin(p/R) per hole. Shown under the sheet and in the model's hole table.
- **Spans as drilled** (`DrillPhysics.gripSpans`): per finger `{mode, sheet, actual, e2e, e2g}`. Sheet = from the centerline thumb, actual = from the moved thumb. Shown under each span on the sheet and drawn on the 3D ball (layer `spans`, view button "グリップ側から").
- **Pinky hole** (`pinky` yes/no, `pinkyBareDia`, `pinkyDepth`, `pinkySpan`, `pinkyGap` = ring–pinky bridge, pitches, `pinkyNoThumbOffset`, double drill). Solved on the sphere like the ring finger (span + bridge by bisection).
- **Marking plan** (`DrillPhysics.markingPlan(holes, layout)`): each hole center as surface distances from the layout GC along the centerline (+ fingers) and across (+ handed side); thumb-to-hole center chords (divider); bridges (edges and centers); with an offset thumb, the tilt between the sheet grip line (centerline thumb) and the drilled one, and the GC shift. Shown in the layout tab card "作図".
- **Customer search**: only matches are listed (no browsing list); with an empty search the screen shows the number of customers.
- **3D view**: sticky at the top of the layout tab (`3Dを小さく` toggles its height).
  - Markers: PIN, CG, PAP, GC, MB. PSA is not drawn; MB is the mark used in shops.
  - The post-drill principal axes (PIN′/MB′) are drawn only with the `drilled` layer, which is off by default.
- Every numeric item is a one-line "label … `<select>`" row. Its options run from min to max in the item's step; an off-grid value (for example a catalog RG) is shown as an extra option.
- Ball picker: maker → model (→ weight).
  - Makers come from `Catalog.allBrands()`, which merges the USBC Approved Ball List with the maker spec catalog.
  - Models come from `Catalog.products(brand)`, newest USBC approval first, grouped by year; ★ marks models with maker RG/Diff.
  - A USBC-only model is referenced as `{ballKey, ball}`. Its box RG/Diff are stored in the arsenal item's ball snapshot.
- 3D core: `CORE_SHAPES.balls[ballKey]` names a core in `js/data/core-shapes.js` (`DesignerAPI.setCoreShape(key)`). Each core has a method `m`:
  - `traced`: slices `s` from Storm 360° images.
  - `cutaway`: a lathe profile `p` from the AI cutaway images.
  - `image`: a lathe profile `p` from one Hammer core image.
  - A ball with no core uses `CORE_SHAPES.template`, scaled by Diff (height × (0.8 + 4·Diff)).
  - Lathe and template shapes get an elliptic section when asymmetric: aspect 1 + 1.5·min(0.4, intDiff/Diff), long axis along the intermediate axis.
  - The shape is visual only. See `docs/CORE-SHAPES.md`.
- Measure sheet: the paper form with every value as a labelled, colour-coded pill at its place (tap = native picker).
- **Printed measure sheet** (メジャーシート印刷 on a ball, and the measure sheet's print button; `measureFormSvg` in `js/manager.js`): the shop's paper form, landscape A4 on one page, drawn as SVG on the original's 1024 × 630 grid (Arial / Helvetica): Name / Address / TEL, Initial / DATE; Dominant Hand; the two finger holes with a pitch cross (four bracketed boxes) and Depth each, the bridge over them, the two spans on the arrows to the thumb, the thumb hole with its pitch cross and Depth; Thumb Solid (1 1/4 Solid, 1 1/8 Solid, other, なし); Pin–PAP 0 ＿ in ( ° ) and PAP ＿ × ＿ upper / lower; Memo; Ball Name, Ball No., Hardness; Grip (Conventional, Modified Conventional, Semi, Semi Finger, Finger, Full Finger Tip, other); Rolling Type (Full Roller, Semi Roller, Spinner, other); Center Focus with Finger / Thumb in; Ball Weight Before / After (LBS, OZ); Ball Balance Finger/Thumb, P. Side/N. Side, Top/Bottom (OZ); the fee table (Measuring, Drilling, Ball Price, Plugging, Total ¥); Measured by / Drilled by. The original's misspellings (Sppinner, Full Filger Tip, Modifier Conventional, Forcus, Thumt, uppe) are written correctly. Values are filled in blue ink: customer name, phone, member number, date (drill date, else the sheet's date), hand, hole sizes (finger: drilled diameter, grip name and inner size; thumb: inner size), depths, bridge, spans (to the middle and ring fingers; middle on the left for a right-hander, mirrored for a left-hander), pitches (forward = toward the palm, lateral + = toward the handed side; zero shown as 0), thumb solid, PAP; with a ball also its name, weight, serial, hardness, Pin–PAP with drill angle × VAL, weights before / after drilling and the drilled static balances from the layout model. Grip comes from the sheet's 指の入れ方 (コンベンショナル → Conventional, セミフィンガー → Semi Finger, フィンガー → Finger). Rolling type, Center Focus, fees and signatures stay blank for the pen. Double drill, thumb oval, the pinky hole and notes go to Memo.
- Coverstock: `Catalog.coverTypeOf(cover)` → solid / pearl / hybrid / reactive / urethane / polyester / unknown; cover name, type, box finish and hardness are kept in the arsenal snapshot.
- Home: customer list → customer info. Tabs: メジャー → ボール → モデル. The モデル tab picks the ball shown (標準 = designer defaults for the ball keys, or one of the customer's arsenal balls). The ボール tab holds the arsenal list and, below it, either the picker for a ball being added or the record of the ball that is open.
  - **List**: groups 所持 / これから開ける (with their counts) and 引退 (folded). Each card: a status badge (所持 filled, これから開ける amber outline), name and weight, drill date or 「まだ穴をあけていません」 and the current surface, cover, core with RG / Diff, layout with its sheet date, and in amber what is not recorded yet (レイアウト不明・ドリル日なし・現在の表面なし). Pressing a card opens it (`aria-pressed`), pressing it again closes it; on a tablet or phone the page scrolls to its record.
  - **Adding a ball** (＋ ボールを追加): the catalog search (Japanese name, maker → ball → weight, 一覧にないボール), its RG・Diff and marks, then ＋ これから開けるボールに追加 / ＋ 所持ボールに追加.
  - **An open ball**: no search or picker and no second spec card — the ball is already chosen and its catalog values are on its card. RG・Diff is shown only when the ball has no maker values (entered by hand). First its record, headed with its name: the status as three buttons 所持 / これから開ける / 引退 (これから開ける → 所持 fills today as the drill date when none is set; a line says what the status means), 管理 (ドリル日, 購入日, 現在の表面, シリアル) and ドリルの記録 (使ったメジャーシート, レイアウト 記録あり / 不明, cover type and name for balls outside the catalog), メモ, then メジャーシート印刷 and 削除 (administrators). レイアウトの変更を保存 appears only when the layout in the model differs from the stored one. Then 重さ and このボールの刻印.

port.

## Workflow and Data Model (`js/store.js`, `js/measure.js`, `js/catalog.js`, `js/manager.js`)

The operational workflow is: customer (personal info) → measure sheet → layout → maker-catalog ball → arsenal.

| Record | Fields |
|---|---|
| Customer | familyName, givenName, kanaFamily, kanaGiven (kana = both, kept for search), code (registration no.), handedness, bowlingStyle (oneHand / twoHand / thumbless), twoHandThumbUse, phone, email, notes, history [{at, summary, reason, fields}] — personal information only |
| Measure sheet (per customer, dated; newest = current) | middleSpan, ringSpanOffset, bridge; per finger: GripType, GripOuter, GripInner, BareDia, Depth, PitchFwd, PitchLat, NoThumbOffset; thumbInner, thumbSolid (yes/no), thumbSolidOuter, thumbDepth, thumbPitchFwd/Lat, thumbOffset; thumbOval, thumbOvalMm, thumbOvalAngle, thumbOvalSide, thumbOvalDepth; per hole: Dd, DdCount, DdAlign, Dd{i}Depth, Dd{i}Delta; papOver, papUp; notes |
| Ball | maker catalog entry (read-only; `js/data/ball-spec-catalog.js`: brand, name, core, coverstock, box finish, specsByWeight {lb: rg, diff, intDiff}, source URL) or a ball registered in the shop (same shape) |
| Arsenal item | ballKey (maker) or ballId (registered) + snapshot of the ball's catalog values, status (owned / planned / retired), measureId (the sheet it is / will be drilled with), weightLb, marks (pinToCg, cgAngle, pinToMb, topWeight), layout (drill, pinPap, val, layoutKnown), serial, surface, drilledAt, acquiredAt, notes |

- **Customer form**: 姓・名 and せい・めい side by side. The reading fills itself from the IME while the name is typed (the kana of `compositionupdate` before conversion; a name typed in kana is its own reading) and stays editable; once the reading is edited by hand it is no longer overwritten (`js/furigana.js`). 会員番号・連絡先・メモ and 変更の記録・削除 are folded.
- **Measure sheet**: 指の入れ方 (コンベンショナル（第2関節まで）/ セミフィンガー（第1・第2関節の間）/ フィンガー（第1関節まで）), 親指の反り, 投げてもらった感想. Hand length (wrist crease to middle-finger tip, mm) is folded under 手の長さ（補正に使うときだけ）: it is not measured at the lanes and only feeds the pitch-chart estimate. Double drill per hole, as drilled: the main bit is the hole size (for the thumb, the thumb inner) and goes to the bottom, the deepest; larger bits are drilled over it from the surface, each shallower. ダブルドリル する/しない → ビットの本数 2–4 → 1本目（メイン）shows its size and depth; each 上から重ねる bit has a size (larger than the bit before, +1/64″ to +1/2″) and a depth (1/32″ steps, shallower than the bit before); changing one bit keeps the later ones in that order. Then 大きいビットの位置 (concentric, or the lower or upper edge flush). The printed sheet lists the bits. Records saved before this change keep double drill on and the bit count; their sizes and depths return to the defaults (the old order was reversed).
- **Printing**: the artifact frame refuses `window.print()`, so the measure sheet (メジャーシート) is saved as a stand-alone A4 HTML file that opens the print dialog when opened; outside a frame it prints directly.
- **Removed** (not used in the shop): the 2D layout map, the marking steps and the friction chart.
- **Ball choice** (`js/catalog.js` `DISTRIBUTORS`, `searchJa`): makers are grouped by Japanese official distributor — ハイスポーツ (Storm, Roto Grip, Hi-Sports; hi-sp.co.jp: STORM日本正規販売代理店, brand pages STORM / ROTOGRIP / HI-SP), サンブリッジ (Brunswick, DV8, Radical, Hammer, Track, Ebonite; sunbridge-group.com 取扱ブランド), ABS (ABS incl. Nanodesu and PRO-am, 900 Global, Motiv; absbowling.co.jp product menu) — and the other USBC brands follow under 国内の正規取扱いなし. ボール名で探す searches those distributors' balls in English or katakana (kana → romaji → a consonant skeleton: ph=f, v=b, l=r, th=s, non-rhotic r dropped, ン before m/b/p dropped, leading ザ = The), the spelling first, then sound matches at the start of a word, newest and maker-spec balls first. **Official Japanese names** (`js/data/ball-names-ja.js`, built by `tools/build_ball_names_ja.py` from `research_notes/ball_names_ja/distributor_names_raw.json`, collected 2026-12-30): 1,339 English/Japanese pairs from the distributors' own product lists — ハイスポーツ (hi-sp.co.jp ball pages), ABS (absbowling.co.jp incl. the archive), サンブリッジ (sunbridge-group.com ball list), and レジェンドスター (legend-star.com, which imported Hammer, Ebonite, Columbia 300 and Track before サンブリッジ: "エボナイト、ハンマー、エイジーオー、レジェンドスターをはじめ各種ブランドのボーリング用品を輸入・製造販売"). 871 names after cleaning; 725 are matched to a USBC / maker-catalog model of the same brand (exact after normalising: roman numerals = digits, "!Q" = "IQ", the list's parenthesised forms, a series word such as Nanodesu in front; never by a shared prefix, so "Black Widow 3.0 Ruby" is not "Black Widow 3.0"). The other 146 are sold in Japan but not on the bundled lists and can be chosen like a USBC-only ball (国内発売・USBC一覧に未掲載); Hi-SP names that exist only as page addresses are not added. Katakana is compared in one spelling (hiragana = katakana, ヴァ = バ, small ァィゥェォ = full size, ウィドウ = ウィドー, ブレイカー = ブレーカー, no ・ / spaces / ー, Latin letters read as letter names so アイキュー = IQ, ジ・ワン = ザ・ワン). Scores: 6 the official name, 5 its start, 4 inside it or every typed word in it, then the English spelling and the sound skeleton as before. Every one of the 871 official names finds its ball in the first ten (test). The hit shows the Japanese name first, with the English name, distributor brand, year and maker-spec mark; the ball card shows the official Japanese name(s) and which distributor uses it. レジェンドスター is a past-distributor group in the maker list (Columbia 300, MoRich, Legend Star); Hammer / Ebonite / Track stay under サンブリッジ, with the Japanese names Legend Star gave them still searchable.
- **Catalog values are fixed**: a ball with published values locks コア形状, RG, トータルDiff and 中間Diff (shown with （メーカー値）, not editable); a ball without published values (USBC list only) or a shop-registered ball takes them from the box. The catalog is bundled data (`js/data/ball-spec-catalog.js`, updated 2026-09-03; USBC list 9/1/2026) and does not update itself: new balls appear when the data files are regenerated from the makers' pages and the USBC list and the app is republished.
- Ranges and steps follow the original measure sheet (span and depth 1/32″, bridge and thumb inner 1/64″, pitch 1/16″; grip outers 7/8, 31/32, 63/64, 1 1/32″ with their inner-diameter lists; bare sizes 32/64–80/64″; thumb-solid outers 1 1/8, 1 1/4, 1 3/8″).
- `toDesignerState({customer, measure, ball, item})` builds the model input: handedness and bowling style from the customer, all sheet fields, the ball's RG/differentials at the item's weight (nearest published weight when that weight is not published, flagged), and the item's marks and layout. An item is always modelled with its own sheet.
- PAP: the PAP of the measure sheet (papOver, papUp from the grip centre) places the PAP on the drilled ball (`Evaluate.core` → `layout.pap`); 軌道予測 uses that body PAP and the bowler's axis rotation and tilt to orient the ball at release, so with an arsenal ball the PIN–PAP distance, flare and axis migration follow the sheet. With the standard ball, PIN–PAP is entered directly.
- UI: the "メジャーシート" fieldset is the sheet editor; with a customer selected, every edit (and PAP edits) is saved to the selected sheet. Personal info is saved explicitly; the changed fields go into the history. The ball fieldset searches the maker catalog by brand and name and shows the per-weight specs, source and USBC Approved Ball List status; changing the weight switches to that weight's catalog values. The arsenal lists owned, planned and retired balls, adds the selected ball as planned or owned, marks a planned ball as drilled, and prints drill and measure sheets.
- Version-1 data (customer profile with PAP, drilled-hole diameters) is migrated: PAP moves to each sheet, drilled diameters become bare holes, "drilled" becomes "owned". Delivery values (speed, rpm, axis) stored by older versions are ignored.
- **Privacy**: data is stored under the localStorage key `drilllayout.prostore.v1` and is never sent anywhere. Deletions use a two-step button instead of browser dialogs.

## Limitations

- The core geometry is a visual approximation. Marks (pin-out, PIN–MB, CG) are entered per ball; RG and differentials come from the maker catalog.
- Grip shapes (tip, semi bump, nub) are modelled as plain cylinders of their inner diameter. Removed material has a uniform density. Absolute drilled RG is about ±0.01 in (it does not model the manufacturer's core geometry).
