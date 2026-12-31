# PawCoup V3 超级版：光标跟随 / 独立桌宠双模式规划与任务书

- **基线提交**：`8d22a96`（`main` · 已完成目录结构重构）
- **目标分支**：`feat/v3-desktop-pet-ultra`（从最新 `main` 切出）
- **产品定位**：打造**一套离线共享 3D 渲染内核、零多余内存开销、可无缝切换的「光标跟随 + 独立桌宠」超级桌面伙伴引擎**，同时兼顾精确鼠标生产力、Boopden 式活物栖息互动与音乐/专注伴读体验。
- **协作模式**：Codex 严格按 `P1 → P2 → P3 → P4 → P5 → P6` 顺序开发并分任务提交，**不运行测试、不打包、不修改二进制资产、不合并到 `main`**，完成后推送功能分支交由人工审查、实测与合并。

---

## 一、重构后项目目录与架构基线

```text
PawCoup/
├── index.html                  # 根入口（跳转到 site/index.html）
├── Restore.cmd                 # 异常退出一键恢复系统光标
├── README.md / LICENSE / package.json
├── site/
│   ├── index.html / app.js / album.js / stickers.js / style.css / atelier.css
│   ├── fonts/                  # 离线 Figtree 字体
│   └── engine/                 # 共享离线 3D 渲染与行为引擎（双端共用）
│       ├── forms.js            # Blender 回导的 9 动物基准（只读保护）
│       ├── pixels.js           # AssemblyScript 编译的内嵌 WASM 光栅化器
│       ├── rig.js              # 10 动物注册表（含 capybara）与姿态基础通道
│       ├── structure.js        # 3D 骨骼求解与 strike() 挥击指向
│       ├── sculpt.js           # 参数化连续截面建模
│       ├── paint.js            # 包围盒/接地/描边/闪光合成（capacity=768）
│       ├── motion.js           # 动作库、智能闲置与 PawController
│       ├── customize.js        # 毛色预设、6 通道配色、比例微调、360° 试穿工坊
│       └── accessories.js      # 基于真实头壳/loft 截面切片的 3D 配饰系统
├── shortcuts/                  # 离线快捷入口 HTML（Play/Expressions/Sprite sheet/Mechanism/Square/Hamster）
├── native/
│   ├── src/                    # Windows .NET Framework 4.8 宿主源码
│   │   ├── App.cs / Windows.cs / Config.cs / Settings.cs / Growth.cs / Gif.cs
│   └── ui/                     # 控制台面板与图标
│       ├── panel.html / renderer.js / paw.ico
├── scripts/                    # 构建、打包、WebView2 恢复与素材导出脚本
├── tests/                      # JS/Playwright 测试与 tests/native/ 探针源码
├── media/                      # 文档预览 PNG/GIF/MP4
├── cursors/                    # 预导出 64×64 静态 .cur / .ani（81 个文件）
├── art/                        # Blender 可编辑工程与 studio 工具链
└── docs/                       # 规划任务书、使用说明、验证报告、行为参考
```

### 架构红线（为什么必须遵守）

1. **100% 本地离线与零外联**：保留 `native/ui/panel.html` 严格 CSP（`connect-src 'none'`），不引入 CDN、网络请求、远端账号、遥测上报或麦克风录音权限。
2. **共享引擎双端同步与内联约束**：
   - 新增共享 JS 放在 `site/engine/`，并同步接入 `site/index.html`、`native/ui/panel.html`、`native/src/App.cs:Content()`；
   - 新增 C# 源码放在 `native/src/`，并同步加入 `scripts/build.ps1` 的 `csc.exe` 编译列表；
   - 所有内联进 `native/ui/panel.html` 的 JS/CSS（含注释）**严禁出现 `</script` 或 `</style` 字面量**（`App.cs:Script()` 会显式抛异常）。
3. **零新增 .NET 第三方依赖**：仅使用 .NET Framework 4.8 BCL、COM Interop（如 Core Audio）与现有 WebView2 DLL，确保 `scripts/build.ps1` 零 NuGet 直接编译。
4. **保护 `site/engine/forms.js` 与系统光标安全**：不破坏原有 9 只动物基准数据；所有新姿态通道默认 `0`；**桌宠模式绝不调用 `SetSystemCursor` 或启动 `Guard`**，切出光标/混合模式时必须可靠恢复系统光标。
5. **单 WebView2 共享渲染多实体**：即使同屏开启 1～4 只桌宠 + 1 个毛线球 + 光标跟随伙伴，也只复用现有的**唯一一个 WebView2 实例与 SharedBuffer**，按实体逐一绘制再分别提交到各自 `PetLayer` 分层窗口，杜绝多实例内存膨胀。
6. **配置向后兼容与原子写入**：继续使用 `%LOCALAPPDATA%\PawCoupLocal\config.ini`（`schemaVersion = 1`，保留未识别键、`.new` + `File.Replace` + `.bak` 原子写），所有新增键给安全默认值。

### Codex 执行边界（硬性要求）

- **禁止运行任何测试或验证命令**：严禁执行 `npm test`、`npm run test:full`、`npm run bench`、`tests/*.cjs`、`scripts\build.ps1 -Check`、`scripts\build.ps1 -GifTest`、Playwright、Blender。
- **禁止打包或重生成素材**：严禁执行 `scripts\package.ps1`、`scripts/export-*.cjs`、`scripts/render-previews.cjs`、`npm run build:skin/cursors/gallery/motion/stickers`。
- **禁止修改二进制资产**：不得改动任何 `*.blend`、`*.cur`、`*.ani`、`*.png`、`*.gif`、`*.mp4`、`*.woff2`、`*.ico`。
- **禁止提交/合并到 `main`**：仅在 `feat/v3-desktop-pet-ultra` 分支开发，每个任务独立 commit，最后推送功能分支。

---

## 二、核心设计：三态运行模式

通过 `config.ini` 键 `mode` 管理，控制台顶部与托盘菜单均可**一键无缝切换**：

| 模式值 | 名称 | 是否替换系统光标 | 桌面常驻独立宠物 | 适用场景 |
| --- | --- | :---: | :---: | --- |
| `cursor` | 光标跟随（默认兼容） | ✅ 是（`Guard`） | ❌ 否 | 喜欢动物跟着鼠标走、拍击点击点 |
| `pet` | **独立桌宠** | ❌ 否（原生指针） | ✅ 是（1～4 只） | 写代码/画图/办公不想指针旁跟东西，希望伙伴在任务栏和窗口顶边陪伴 |
| `hybrid` | **混合双开** | ✅ 是（`Guard`） | ✅ 是（1～4 只） | 一只跟着指针干活，其他伙伴在窗口顶边看你或玩毛线球 |

---

## 三、完整需求清单与任务链（`P1 → P6`）

---

### 任务 P1（P0）：双模式架构与桌宠分层渲染底座

- **为什么这样做（Why）**
  - 当前 [native/src/App.cs](file:///d:/work/overcode/PawCoup/native/src/App.cs) 只有“启用系统光标”单一路径，且只有 1 个完全鼠标穿透（`HTTRANSPARENT = -1`）的 `Layer` 窗口。
  - 要在不增加内存占用、不影响用户原生光标的前提下实现独立桌宠，必须抽象出**多实体分层透明窗口 + 基于 Alpha 像素的精确局部命中穿透 + 单 WebView2 分批渲染调度**。
- **期望结果是什么样的（Expected Outcome）**
  - 新增 `mode` 三态切换（`cursor` / `pet` / `hybrid`），在控制台主面板和托盘右键菜单均可一键切换：
    - 切到 `pet` 时，若先前接管了系统光标，立刻释放 `Guard` 并恢复原生系统光标；
    - 切到 `cursor` 时，隐藏所有桌宠分层窗口并暂停物理；
    - 切到 `hybrid` 时两者共存，共享同一个 WebView2 渲染器。
  - 桌宠分层窗口 `PetLayer` 支持**像素级点击穿透**：只有鼠标落在动物不透明区域（Alpha > 32）时才接收悬停/点击/拖拽/滚轮/右键事件，其余透明像素（99% 屏幕）完全穿透给底层窗口，绝不抢焦点（`WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_LAYERED`）。
  - 在 `site/engine/desktop-pet.js` 实现单实体桌宠状态与动作驱动，复刻复用现有 `PawRig` / `PawClips` / `PawPaint` / `PawCustomize` / `PawAccessories` 全部能力（含外观与 3D 配饰实时生效）。
- **涉及文件与核心技术方案（Implementation Spec）**
  - **新增 `native/src/PetWorld.cs`**（加入 `scripts/build.ps1`）：
    - 封装 `PetLayer : NativeWindow, IDisposable`：独立于鼠标光标的 `Layer`，维护当前帧 BGRA 副本（或 Alpha 位图快照）与窗口矩形。
    - `WndProc` 处理 `WM_NCHITTEST (0x0084)`：将屏幕坐标映射到 `PetLayer` 局部像素，仅当 `alpha > 32` 时返回 `HTCLIENT (1)`（或通过 `WS_EX_TRANSPARENT` 动态切换 + 原生消息），否则返回 `HTTRANSPARENT (-1)` 实现精确穿透；`WM_MOUSEACTIVATE (0x0021)` 返回 `MA_NOACTIVATE (3)` 确保永不抢焦点。
    - 定义 `PetWorld` 管理器：维护 `List<PetEntity>`（当前阶段先跑通 1 只主宠物，结构原生支持最多 4 只）、共享渲染请求队列（通过 seq/entityId 协议分帧回写 SharedBuffer）以及统一启停/隐显/生命周期回收。
  - **新增 `site/engine/desktop-pet.js`**（同步接入 `site/index.html`、`native/ui/panel.html` 占位符 `{{DESKTOP_PET}}` 与 `native/src/App.cs:Content()`）：
    - 导出 `window.PawPetWorld`：管理多个独立实体（各自位置、朝向、速度、姿态状态机、idle 调度、独立外观 ID），提供 `renderPet(entityId, ...)` 批量将指定实体绘制到 SharedBuffer 并返回边界框 `(left, top, size, state)`。
  - `native/src/App.cs`、`native/src/Settings.cs`、`native/ui/panel.html`、`native/ui/renderer.js`：
    - 接入 `mode`（`cursor` / `pet` / `hybrid`）读取、持久化到 `config.ini` 与 UI 分段切换按钮。
    - 当 `mode == "pet"` 时，即使未启用系统光标，也独立驱动 `PetWorld` 定时器（默认 ~33ms / 30fps，交互/掉落/玩耍时提至 ~16ms / 60fps，省电且丝滑）。
- **边界与约束（Constraints）**
  - `cursor` 模式下行为与现有版本 100% 兼容，不得引入额外开销。
  - `PetLayer` 绝不触发 `SetSystemCursor`，绝不夺取用户输入焦点。
  - 注意 `native/ui/renderer.js` 已有 `pixels`（`cap = 896`）SharedBuffer 协议：桌宠提交指令用独立前缀（如 `drawPet` / `framePet`），避免与光标 `draw` / `frame` 互相覆盖冲突。

---

### 任务 P2（P0）：真实桌面表面感知与窗口顶边栖息（Window Perching + 多屏漫步）

- **为什么这样做（Why）**
  - 独立桌宠与普通挂件最大的体验分水岭在于“像真的住在桌面窗口上”（参考 Boopden 的核心亮点 `"The top of a window is a seat"`）。
  - 如果宠物只能在屏幕最底边平面徘徊，缺乏空间层次与惊喜感；只有能感知真实可见窗口顶边、随拖动骑乘、窗口关掉时自然落下，才能产生强烈生命力。
- **期望结果是什么样的（Expected Outcome）**
  - 新增 `native/src/WindowSurfaces.cs` 平台感知器（后台线程每 ~100ms 采样一次，**绝不阻塞 UI/渲染线程**）：
    - 为每块显示器提供**工作区底边平台**（自动避开 Windows 任务栏区域，适配任务栏在底/顶/左/右及多屏不同 DPI）；
    - 枚举可见、未最小化、非全屏、非自身窗口、非 cloak（UWP 隐藏后台窗）的顶层应用窗口，使用 `DwmGetWindowAttribute(DWMWA_EXTENDED_FRAME_BOUNDS)` 获取**真实可视顶边**（排除 Win10/11 透明阴影边框偏移！）；
    - 做简明 Z-order 遮挡裁切：只保留真正未被上方大窗口盖住的可见顶边线段（宽度 ≥ 96px 才适合落脚）。
  - **栖息与物理行为**：
    - 宠物可以在当前平台左右散步，走到平台边缘时自然停下张望或转身；
    - 闲置一段时间后会主动**纵身一跃**跳到附近合适的窗口顶边栖息；
    - **拖窗骑乘**：当宠物所栖息的窗口移动时，宠物脚底紧贴顶边实时跟随平移（`dx, dy` 补偿），不会悬空脱节；
    - **失支撑下落**：窗口被最小化、关闭、最大化贴顶或被遮挡时，宠物触发短暂惊讶小表情并带重力加速度向下掉落，精准落在下方可见窗口顶边或任务栏地面，带轻盈落地压扁与回弹；
    - **多屏漫步**：支持跨多显示器连续行走或被用户拎到副屏并自动适配目标屏幕 DPI 与缩放。
- **涉及文件与核心技术方案（Implementation Spec）**
  - **新增 `native/src/WindowSurfaces.cs`**（加入 `scripts/build.ps1`）：
    - 只读 Win32/DWM P/Invoke：`EnumWindows`、`IsWindowVisible`、`IsIconic`、`GetWindowRect`、`DwmGetWindowAttribute`（`DWMWA_EXTENDED_FRAME_BOUNDS = 9`、`DWMWA_CLOAKED = 14`）、`GetWindowLong`（排除 `WS_EX_TOOLWINDOW` 与自身 PID）。
    - 输出不可变快照 `Surface[]`（`Id`, `Hwnd`, `Left`, `Right`, `Y`, `IsTaskbar`, `DpiScale`）。
    - 维护水平遮挡区间集合（从 Z-order 顶到底扫描），切出真实未被覆盖的顶边区间。
  - `native/src/PetWorld.cs`：
    - 每只宠物绑定 `CurrentSurfaceHwnd`（或任务栏地面 ID）与水平偏移 `OffsetX`；每帧校验对应平台最新位置，自动执行骑乘同步或重力下落（`vy += gravity * dt` + 落地弹跳 + `squash` 压扁）。
    - 支持平台间跳跃抛物线轨迹（目标为上方窗口或相邻平台）。
  - `native/src/Windows.cs`：
    - 如需跨文件复用已有 `EnumWindows` / `IsWindowVisible`，改为 `internal` 避免重复声明。
- **边界与约束（Constraints）**
  - 平台采样严格在后台节流（~100ms），禁止在 16ms 渲染帧内同步枚举全系统窗口。
  - 当某个窗口正在被用户高速拖动时，仅更新宠物坐标跟随，不要频繁触发重跳或失稳掉落。

---

### 任务 P3（P0）：直接物理交互、近身手势、右键原生菜单与全局隐显热键

- **为什么这样做（Why）**
  - 独立桌宠脱离了全局光标替代逻辑，用户需要像摆弄桌面小玩偶一样直接“拎起它、甩它、摸它、点它、右键指挥它”，并且能在打游戏/开会/录屏时一键藏起来。
- **期望结果是什么样的（Expected Outcome）**
  - **直接物理交互**：
    - **拎起拖拽（Pick up & Toss）**：在宠物身上按住左键拖动，立即触发拉伸姿态 `stretch` + 小脚轻晃；松手时继承适量拖拽惯性速度（钳制安全最大值）进入抛物线自由落体，精准落到下方窗口顶边或任务栏地面。
    - **悬停轻抚（Stroke）**：鼠标在宠物身上慢速小幅来回拂过 → 开心眯眼脸红/撒娇微反应。
    - **单击 / 双击 / 滚轮 / 绕圈**：单击朝光标方向拍爪并带四芒星反馈；双击触发专属招牌动作；在宠物身上滚轮触发团身前滚翻（可在当前平台滚一小段！）；绕着它画两圈触发惊讶/转圈反应。
  - **独立右键原生菜单（Right-click Pet）**：
    - 弹出简洁原生菜单：切换该宠伙伴、触发招牌/小剧场/撒娇/前滚翻/睡觉、**「跳到任务栏」/「随机跳上窗口」**、开关「允许爬窗口」、新增/移除伙伴（对接 P4）、打开外观工坊、切回光标模式、隐藏桌宠。
  - **全局隐显热键与静默退避**：
    - 新增可自定义「桌宠隐显热键」（默认 `Ctrl + Alt + P`，存入 `config.ini` 键 `petHotkey`），冲突安全提示不阻塞；
    - 复用现有全屏游戏/PPT（`SHQueryUserNotificationState`）、`deny.txt` 退避名单、锁屏/挂起逻辑，命中时自动隐藏全部桌宠并暂停物理与计时，退出后平滑恢复。
- **涉及文件与核心技术方案（Implementation Spec）**
  - `native/src/PetWorld.cs`：
    - 在 `PetLayer` 中响应 `WM_LBUTTONDOWN` / `WM_MOUSEMOVE` / `WM_LBUTTONUP` / `WM_LBUTTONDBLCLK` / `WM_MOUSEWHEEL` / `WM_RBUTTONUP`（使用 `SetCapture` / `ReleaseCapture` 确保高速拖动不丢失指针）。
    - 计算拖放释放瞬时速度 `(vx, vy)` 并做合理限幅；屏幕左右边界反弹/停留，永不甩飞到不可见屏幕外。
    - 集成独立右键 `ContextMenuStrip`（支持中文文案与当前宠物动作名）。
  - `native/src/Settings.cs`、`native/src/App.cs`、`native/ui/panel.html`、`native/ui/renderer.js`：
    - 增加 `petHotkey` 自定义录制/预设与「桌宠设置」分区（模式切换、允许爬窗口 `perchEnabled`、默认大小缩放 `petScale`、桌宠隐显开关、一键召回全部伙伴到当前屏任务栏）。
- **边界与约束（Constraints）**
  - 热键注册继续采用双 ID 预留机制，绝不因冲突卡死启动或丢掉现有热键。
  - 鼠标消息全部基于 `PetLayer` 局部命中接收，绝不安装全局鼠标/键盘钩子。

---

### 任务 P4（P1）：多宠同屏与群宠社交 AI（1～4 只伙伴共存互动）

- **为什么这样做（Why）**
  - 单宠虽可爱，但 2～4 只性格迥异的小动物在任务栏/窗口顶边相遇、对视贴贴、一起打盹或追同一只毛线球（参考 Boopden 的多猫乐趣），会带来成倍的情绪价值与分享欲。
- **期望结果是什么样的（Expected Outcome）**
  - **多宠管理（1～4 只，默认 1 只，上限严格 4 只防资源浪费）**：
    - 用户可在控制台或右键宠物菜单随时「添加一位伙伴」/「送走这只伙伴」；
    - 每只宠物拥有独立 `instanceId`、`coat`、坐标/速度/栖息平台、动作状态机，并复用对应物种的外观配方与 3D 配饰；配置持久化到 `config.ini`（键 `pets`，重启自动还原阵容与各自开关）。
  - **同平台轻量社交 AI（零复杂寻路开销）**：
    - 当两只宠物站在**同一水平平台**且距离小于 `110px * scale` 时，低频（有冷却时间，避免刷屏抽搐）触发自然互动：
      1. **相遇打招呼**：互相转向对方，同时眨眼微笑或轻点一下头；
      2. **撒娇贴贴 / 拍爪嬉戏**：一只发起 `affection` 或轻挥爪，另一只呼应；
      3. **结伴打盹**：一方入睡时，靠近的另一方更倾向慢慢靠过来坐下或躺下伴睡。
    - 每只宠物的陪伴时间正常计入已有 `Growth.cs` 亲密度（上限控制避免刷分，可按主活跃宠或均摊温和记录）。
- **涉及文件与核心技术方案（Implementation Spec）**
  - `native/src/PetWorld.cs`：管理最多 4 个 `PetEntity` 及其 `PetLayer`，协调社交冷却与配对事件（禁止两只宠物互相覆盖或死锁）。
  - `site/engine/desktop-pet.js`：增加实体间面对面转向、社交配对状态（`greet` / `play` / `napTogether`）及轻微防重叠排斥力（保持舒适间距）。
  - `native/src/Settings.cs`、`native/ui/panel.html`、`native/ui/renderer.js`：增加「桌面伙伴阵容」卡片（增删 1～4 只、查看每只位置与状态、一键召集回主屏任务栏）。
- **边界与约束（Constraints）**
  - 严格限制同屏宠物数量 ≤ 4 只；共享同一个 WebView2 与 SharedBuffer，分时轮询提交渲染，确保低 CPU 占用。
  - 若某只宠物正在被用户拖拽或播放招牌/吃东西演出，不得被社交 AI 强行打断。

---

### 任务 P5（P1）：安全拖文件喂宠（系统回收站）+ 桌面零食与物理毛线球玩具

- **为什么这样做（Why）**
  - 参考 Boopden 的「拖文件喂宠」和 Cat cursor 的「毛线球玩具」，让桌宠不仅是“看着好玩”，还能成为**真正物理可交互、带一点实用功能的桌面小帮手**。
- **期望结果是什么样的（Expected Outcome）**
  - **1. 安全拖文件喂宠（默认关闭，用户显式开启）**
    - 在设置中心提供「拖文件喂宠（移入回收站）」开关，首次开启弹出明确提示：**“松手后文件仅会被安全移入 Windows 回收站，不会永久删除，随时可还原；系统文件夹/驱动器/快捷方式安全拒绝。”**
    - 开启后，将普通文件拖到桌宠实体上松开 → 触发可爱“吃掉/藏起来”动作 + 短暂气泡（如「真香！已放入回收站 · 可在回收站还原」），底层严格调用 Windows `SHFileOperation`（`FO_DELETE` + **`FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT`**）。
    - **安全护栏**：拒绝盘符根目录、系统受保护目录、只读/无权限文件；超过 5 个文件或总体积过大时二次提示确认或礼貌摇头拒吃；操作失败时弹出清晰气泡提示且绝不静默丢文件。
  - **2. 桌面物理毛线球玩具（一键放出/收回）**
    - 控制台/托盘/右键菜单可「放出毛线球 / 收回毛线球」。
    - 独立小型无焦点分层窗口（复用 `PetLayer` 同款透明窗口技术），用 Canvas/矢量绘制精致毛线球与滚动阴影。
    - 真实桌面物理：用户可**拎起甩出**，受重力下落、在窗口顶边与任务栏弹跳滚动、碰到屏幕边界反弹、滚出窗口边缘后自由落向下方平台。
    - **吸引群宠追逐**：毛线球滚动时，附近处于闲置/坐姿/散步的桌宠会转向注视、小跑追过去并抬爪轻轻拍拨毛线球（赋予球一个小冲量继续滚！）。
  - **3. 一键投喂专属零食**
    - 托盘/右键/控制台点「投喂零食」，在宠物前方平台生成一个短暂的小零食视觉（如熊猫竹笋、水豚橘子、仓鼠瓜子、小鸡米粒），宠物低头开心咀嚼数秒并微涨亲密度。
- **涉及文件与核心技术方案（Implementation Spec）**
  - **新增 `native/src/FileFeeder.cs`**（加入 `scripts/build.ps1`）：
    - 封装 `DragAcceptFiles`、`WM_DROPFILES (0x0233)`、`DragQueryFile`、`DragFinish` 及安全路径校验（拒绝驱动器根路径/系统目录）。
    - 封装 `shell32.dll` `SHFileOperationW`（结构体严格注意 x64 对齐与双 `\0` 结尾路径列表，标志位强制包含 **`FOF_ALLOWUNDO`**，**严禁直接调用 `File.Delete` 或 `Directory.Delete`**！）。
    - 若开启 `fileFeed`，仅在桌宠不透明窗口启用 `DragAcceptFiles(hwnd, true)`。
  - `native/src/PetWorld.cs` & `site/engine/desktop-pet.js`：
    - 增加 `YarnToy`（毛线球分层窗口 + 重力/弹跳/平台碰撞/拖拽甩出物理 + 与群宠距离检测触发追扑拍球）。
    - 增加 `snack` 喂食状态与短时小道具绘制（复用 `paint.js` / `desktop-pet.js` 的轻量 `family = 4` 体积，不修改 `forms.js`）。
  - `native/src/Settings.cs`、`native/ui/panel.html`、`native/ui/renderer.js`：
    - 新增 `fileFeed` 安全开关（默认 `0`）、放出/收回毛线球按钮、投喂零食按钮。
- **边界与约束（Constraints）**
  - **文件喂宠硬底线**：默认关闭；绝不使用 `File.Delete` / `Directory.Delete` / 无 `FOF_ALLOWUNDO` 的删除 API；每一步都必须可从 Windows 回收站完整恢复。
  - `SHFileOperationW` 必须在后台线程执行并捕获全部异常，防止大文件或占用文件卡死渲染线程。

---

### 任务 P6（P1 · 超越版亮点）：WASAPI 音乐律动伴舞 + 专注伴读联动 + `.pawcoup.json` 外观包拖拽导入

- **为什么这样做（Why）**
  - 把 PawCoup 的桌面陪伴感再推高一个维度：听歌时伙伴在任务栏/窗口顶边随真实节拍晃脑袋摇尾巴、写代码专注到点时轻轻探头伸懒腰提醒、看到朋友分享的可爱外观包一拖就穿。
- **期望结果是什么样的（Expected Outcome）**
  - **1. 纯本地 WASAPI 音乐律动伴舞（默认关闭，用户一键开启）**
    - 通过 Windows Core Audio COM（`IMMDeviceEnumerator` + `IAudioMeterInformation`）读取**默认音频输出设备的实时音量峰值**（**绝对不请求、不访问麦克风！**）。
    - 检测到持续音频输出且出现节拍脉冲时，处于空闲/坐姿/栖息状态的桌宠自动进入轻量律动状态：随节拍点头（`nod`）、左右轻晃（`tilt`/`slide`）、摇尾或轻拍小脚/小翅，并偶发飘出极克制的小音符符号；音频静音/停止后自然回到日常闲置节奏。
    - 遵循全屏退避/锁屏静音机制，零 CPU 浪费（约 20–30Hz 后台采样，静音时降频）。
  - **2. 专注伴读联动（升级现有 `breakMinutes` 休息提醒）**
    - 在 `pet` / `hybrid` 模式下，休息提醒不再只在隐藏光标旁发生：桌宠会主动起身伸大懒腰、跳一下吸引注意，并在头顶弹出约 4 秒温和提醒气泡（不弹系统强通知、不抢焦点）。
  - **3. `.pawcoup.json` 外观包拖拽导入/导出**
    - 支持在控制台与外观工坊中将当前伙伴外观（含配色、比例、3 槽位配饰、节日设置）导出为单个 `.pawcoup.json` 文件，或**直接将 `.pawcoup.json` 文件拖入控制台/外观工坊窗口**一键校验应用并持久化。
- **涉及文件与核心技术方案（Implementation Spec）**
  - **新增 `native/src/AudioMeter.cs`**（加入 `scripts/build.ps1`）：
    - 纯 C# `[ComImport]` 定义 `MMDeviceEnumerator`、`IMMDeviceEnumerator`、`IMMDevice`、`IAudioMeterInformation`（只读 `GetPeakValue`，**零第三方库、零麦克风访问**），带完整 `Marshal.ReleaseComObject` 释放与默认播放设备变更/无音频设备时的静默降级。
  - `site/engine/desktop-pet.js` & `site/engine/motion.js`：
    - 增加轻量 `beat`（`0..1`）通道与 `dance` 节拍叠加（不打断拖拽、拍击、吃东西、前滚翻或招牌动作）。
  - `site/engine/customize.js` & `native/ui/renderer.js` & `native/src/App.cs`：
    - 扩展外观配方导入导出为 `.pawcoup.json` 文件下载/拖放解析（沿用严格 `parse()` 校验，拒绝超 8KB、未知 schemaVersion 或越界参数，绝不执行任何脚本内容）。
    - 增加 `musicDance` 开关存入 `config.ini`（默认 `0`）。
- **边界与约束（Constraints）**
  - **绝对不碰麦克风**（`EDataFlow.eRender` 输出端峰值监测，非 `eCapture`）。
  - `.pawcoup.json` 严格为纯数据 JSON，绝不允许携带或执行 JS 代码。
  - COM 对象生命周期安全，在无声卡/远程桌面/设备热插拔时静默回退 `beat = 0` 不崩溃。

---

## 四、推荐实施顺序与 Git 提交规范

请从最新 `main`（`8d22a96` 或更新提交）切出分支 **`feat/v3-desktop-pet-ultra`**，严格按以下顺序串行完成，**每个任务独立 1 个 commit**：

| 顺序 | 任务 | 推荐 Commit Message |
| --- | --- | --- |
| 1 | P1 | `feat(pet): add cursor/pet/hybrid modes with click-through layered host and shared renderer` |
| 2 | P2 | `feat(pet): add DWM window-top surface detection, perching, riding and multi-monitor physics` |
| 3 | P3 | `feat(pet): add direct drag/toss physics, pet gestures, context menu and toggle hotkey` |
| 4 | P4 | `feat(pet): support up to four concurrent desktop pets with cooperative social AI` |
| 5 | P5 | `feat(pet): add safe Recycle-Bin file feeding, snack drops and physics yarn ball toy` |
| 6 | P6 | `feat(pet): add local WASAPI output beat dancing, break cue and .pawcoup.json drag-import` |

### 交付与审查报告要求

1. 全部完成后推送功能分支：`git push -u origin feat/v3-desktop-pet-ultra`（**不要合并到 `main`，不要强推**）。
2. 在最终回复输出面向人工审查的《V3 变更清单与核查重点》，包含：
   - 全部 6 个 commit 列表与改动文件；
   - **全部新增文件路径清单**（供团队同步更新 `scripts/package.ps1` 清单）；
   - 重点安全核查项（`PetLayer` `WM_NCHITTEST` 无焦点穿透、`SHFileOperationW` 强制含 `FOF_ALLOWUNDO`、无 `File.Delete`、COM `eRender` 只读输出且释放无泄漏、零 `</script`/`</style`、零新增第三方依赖、`site/engine/forms.js` 零改动）；
   - 建议人工团队实测的验收清单。
