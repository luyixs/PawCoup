# PawCoup 阶段 1～阶段 2 开发规划与任务书

- **基线提交**：`5c8933f559454a7384f31d3bbf1a1b5c792fbe48`（`main`）
- **目标分支**：`feat/phase1-2-roadmap`（从最新 `main` 切出）
- **适用范围**：阶段 1（P0 · 桌面体验补齐与轻量效率陪伴）至阶段 2（P1 · 参数化个性化、3D 配饰、轻养成与角色扩展解耦）
- **协作模式**：AI 开发代理（Codex）严格按本任务书完成代码开发与分任务提交，**不执行测试、不执行打包、不生成二进制媒体资产、不直接合并到 `main`**，完成后推送功能分支交由人工团队审查、实测与合并。

---

## 一、项目基线与架构红线

当前 PawCoup 由两层组成：

1. **共享离线 3D 程序化引擎（`site/`）**：`forms.js`、`pixels.js`（AssemblyScript 编译的内嵌 WebAssembly 光栅化器）、`rig.js`、`structure.js`、`sculpt.js`、`paint.js`、`motion.js`；网页端另有 `stickers.js`、`album.js`、`app.js`、`index.html`、`style.css`。
2. **Windows 桌面宿主（`native/`）**：基于 .NET Framework 4.8 WinForms + WebView2 `SharedBuffer` + 分层窗口 `UpdateLayeredWindow`，核心文件为 `App.cs`、`Windows.cs`、`Gif.cs`、`panel.html`、`renderer.js`。

### 架构红线（为什么必须遵守）

1. **100% 本地离线与零外联**
   - *原因*：`README.md` 承诺零数据上传，且 `native/panel.html` 使用严格 CSP（`default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; connect-src 'none'`）。任何远程资源、CDN、统计上报或第三方网络库都会破坏安全性与离线可用性。
2. **共享引擎双端同步与内联脚本约束**
   - *原因*：桌面端不是加载网页文件，而是由 `native/App.cs` 的 `Content()` 将 `site/*.js` 内联替换进 `native/panel.html` 的占位符；且 `Script()` 会校验脚本中**不能出现 `</script` 字面量**，否则直接抛 `InvalidDataException` 启动失败。
   - *要求*：凡新增共享 JS 模块，必须同时接入 `site/index.html`、`native/panel.html` 占位符、`native/App.cs:Content()` 替换逻辑；脚本代码与注释内严禁出现 `</script` 字符串。
3. **保护 Blender 生成源 `site/forms.js`**
   - *原因*：`site/forms.js` 由 `art/studio/export_guides.py` 从 Blender 工程回导生成，直接改写会导致下次 Blender 导出覆盖或比例漂移。
   - *要求*：毛色主题、自定义色板、体型微调必须通过独立的**非破坏性覆盖层**实现，保留 `forms.js` 的 9 只动物基准数据不动。
4. **保持 60 FPS 交帧性能与系统光标安全底线**
   - *原因*：`native/App.cs` 使用 `MotionTick = 15` 并在单帧内复用 `PawPaint.prepare(f.pose)`；`site/paint.js` 的控制体数组上限为 `capacity = 640`（`step = 17`）；系统光标通过独立 `Guard` 子进程安全替换 `Win.Roles`（`32512`/`32649`/`32514`/`32650`）并在异常退出时调用 `Win.Restore()`，绝不修改注册表光标方案。
   - *要求*：不得在高频 `Tick()` 中引入阻塞调用（如同步枚举慢窗口、无超时 `SendMessage`）；新增 3D 配饰必须控制体积数量；任何异常路径都要确保 `Guard` 释放并恢复系统光标。
5. **零新增 .NET 第三方依赖与向后兼容的原子存储**
   - *原因*：`build.ps1` 直接调用 .NET Framework 4.8 自带 `csc.exe`，仅引用 `Microsoft.Web.WebView2.WinForms.dll` 和 `Microsoft.Web.WebView2.Core.dll`（无 NuGet 构建步骤）；本地数据存放于 `%LOCALAPPDATA%\PawCoupLocal`，现存 `settings.txt`、`stats.txt`、`deny.txt`、`gestures.txt` 采用 `.new` + `File.Replace` + `.bak` 原子写入。
   - *要求*：C# 代码仅使用 .NET Framework 4.8 BCL 与现有 WebView2 DLL；新增配置必须无损迁移旧文件，继续使用原子写入。

### Codex 执行边界（硬性要求）

- **禁止运行任何测试或验证命令**：不要运行 `npm test`、`npm run test:full`、`npm run bench`、`check-site.cjs`、`checks/*.cjs`、`.\build.ps1 -Check`、`.\build.ps1 -GifTest`、Playwright、Blender 等。
- **禁止打包或重生成素材**：不要运行 `.\package.ps1`、`export.cjs`、`preview.cjs`、`stickers.cjs`、`npm run cursors`、`npm run gallery`、`npm run motion`、`npm run stickers`、`npm run build:skin`。
- **禁止改动已有二进制文件**：不得修改任何 `*.blend`、`*.cur`、`*.ani`、`*.png`、`*.gif`、`*.mp4`、`*.woff2`、`*.ico`。
- **禁止修改 `main` 分支**：所有开发只在 `feat/phase1-2-roadmap` 分支进行，按任务粒度分 commit 提交并推送该分支。
- **交付说明要求**：由于未执行打包脚本，最终报告中必须列出全部新增文件清单（特别是 `site/` 下新增 JS 与 `docs/` 新增文档），便于人工审查后同步更新 `package.ps1` 的显式清单。

---

## 二、阶段 1（P0）：桌面体验补齐与轻量效率陪伴

阶段 1 聚焦于将 Windows 桌面端从“需要手改配置文件的极客玩具”升级为“开箱即用、低打扰、顺手有帮助的日常桌面伙伴”。

---

### 任务 T1-1：可视化配置中心（手势规则 + 退避应用名单 + 自定义恢复热键）

- **为什么这样做（Why）**
  - 当前 `native/App.cs` 的 `gestures.txt` 和 `deny.txt` 只能由用户打开 `%LOCALAPPDATA%\PawCoupLocal` 手工编辑文本，普通用户几乎不会使用，也容易写错键名或动作名。
  - 当前全局恢复热键硬编码在 `App.cs:StartActive()`（`Win.RegisterHotKey(Handle, 4120, 0x4003, 0x79)`，即 `Ctrl + Alt + F10`）；一旦被显卡驱动、截图软件或 IDE 占用，就会抛出异常并直接阻止启用系统光标。
- **期望结果是什么样的（Expected Outcome）**
  - 桌面控制台将「手势规则」从只读弹窗升级为**可交互设置中心**（可通过弹窗标签页或分区呈现）：
    1. **手势映射**：为 `double`（左键双击）、`xb1`（侧键 1）、`xb2`（侧键 2）提供下拉选择器，覆盖全部 18 个 `knownActions` 及 `none`（禁用）；保存后立即更新内存 `rules` 并原子写回 `gestures.txt`，同时提供「恢复默认」按钮。
    2. **退避应用名单**：列出当前已保存的退避进程，并可一键读取当前打开的可见窗口进程列表，支持勾选添加、手动输入进程名（自动规范化去掉 `.exe` 与大小写）及一键移除；保存后立即更新内存 `deny` 并原子写回 `deny.txt`。
    3. **恢复热键设置**：支持从安全预设（如 `Ctrl+Alt+F10`、`Ctrl+Alt+F9`、`Ctrl+Shift+F12`、`Ctrl+Alt+Pause`）选择或通过键盘录制自定义组合键（要求至少包含一个修饰键）；保存后立即重新注册热键，若被占用则在界面明确提示并保留旧热键或允许用户换键，不直接卡死启用流程。
- **涉及文件与核心技术方案（Implementation Spec）**
  - `native/App.cs`：
    - 新增消息处理：`getSettings` / `saveGestures` / `saveDeny` / `listProcesses` / `saveHotkey`。
    - 保持兼容旧 `gestures.txt`（支持 `none` 动作值，读取时跳过未知键或无效值）与 `deny.txt`，写入继续走原子写 `.new` + `File.Replace` + `.bak`。
    - 将硬编码热键改为字段 `hotkeyModifiers` / `hotkeyVk`（默认 `0x4003` / `0x79`），支持运行时安全反注册再重新注册；若启动时注册失败，降级提示用户更换热键并在界面保持可操作（或给出明确错误与一键打开热键设置）。
    - 新增枚举桌面可见窗口对应进程名的辅助方法，去重并过滤自身进程与空名称。
  - `native/Windows.cs`：
    - 按需补充只读 P/Invoke（如 `EnumWindows`、`IsWindowVisible`、`GetWindowTextLength`），禁止引入阻塞操作。
  - `native/panel.html` & `native/renderer.js`：
    - 升级现有 `#info` `<dialog>` 或新增设置 `<dialog>`，提供清晰的「手势」「退避名单」「热键」三个标签页；风格沿用当前暖灰纸面 + 金色高亮变量（`--paper`、`--gold`、`--ink`）。
    - 同步更新面板底部提示文案中的恢复热键显示（不再写死 `Ctrl + Alt + F10`）。
- **边界与约束（Constraints）**
  - 不改变现有 `gestures.txt` / `deny.txt` 基础语法（行格式仍保持 `key=value` 与单行进程名），确保手改旧文件依然兼容。
  - 热键录制仅在用户主动点击「录制」时于面板前端捕获，不安装全局键盘钩子。

---

### 任务 T1-2：托盘快速操控与按前台应用自动切换场景（Auto-Profile）

- **为什么这样做（Why）**
  - 当前 `App.cs:SetupTray()` 托盘右键只有「打开控制台 / 启用恢复 / 打开离线网站 / 3 套固定配置 / 退出」，想换一只动物或触发动作必须重新打开主窗口，操作链条过长。
  - 三套场景配置（`work` / `daily` / `play`）的参数在 `ApplyProfile()` 中写死（`80/0/true`、`100/0/true`、`115/55/false`），且用户在编码软件、演示软件、浏览器之间切换时需手动切配置。
- **期望结果是什么样的（Expected Outcome）**
  - 托盘右键新增：
    - **「切换伙伴」子菜单**：列出全部当前可用动物并带当前选中勾选，点击即刻切换角色并同步界面与设置。
    - **「快捷表演」子菜单**：触发当前伙伴的招牌动作、小剧场、撒娇、前滚翻。
  - 三套配置（`work` / `daily` / `play`）支持在控制台将当前大小、音效、点击点偏好「保存为当前配置」，不再每次覆盖成硬编码默认值。
  - 新增**按应用自动切配置（Auto-Profile）**：用户可配置「进程名 → 配置名（`work` / `daily` / `play`）」映射及总开关；后台沿用 `CheckQuiet()` 的 500ms 节流与 `Win.ForegroundProcess()` 检查前台进程。切入命中进程时自动应用目标配置，切离后还原到基准配置；**若用户在当前窗口手动切换了配置，则手动选择优先，直到前台进程再次变化**。
- **涉及文件与核心技术方案（Implementation Spec）**
  - `native/App.cs`：
    - 抽出配置参数结构体/字典，包含 `work`/`daily`/`play` 三组 `{ scale, volume, point }` 与 `autoProfileEnabled`、`autoProfileRules`（`process -> profile`）。
    - 在 `CheckQuiet()` 同一 500ms 节流点内调用 `CheckAutoProfile()`（仅在 `!muted` 时生效，退避名单优先级高于自动切配置）。
    - 区分 `baseProfile`（用户手动选择）与 `autoAppliedProfile`（规则临时触发），避免来回跳变或错误覆盖用户的持久化基准配置。
    - 扩展 `SetupTray()` 动态生成角色与动作子菜单，角色切换后实时更新勾选态与动作文案（如「抱竹开饭」「举爪威慑」）。
  - `native/panel.html` & `native/renderer.js`：
    - 在设置中心新增「场景配置」标签页：管理三套配置参数、一键保存当前参数到所选配置、开关自动切换及增删「进程 → 配置」规则。
- **边界与约束（Constraints）**
  - `CheckAutoProfile()` 不得新增高频定时器，必须复用现有 500ms 周期。
  - 自动切配置触发的临时变化不要覆盖用户的 `baseProfile`，也不要在 `point` 切换时留下卡死的 `Guard`。

---

### 任务 T1-3：轻量状态气泡工具箱（CapsLock/输入法提示 + 音量气泡 + 取色器增强）

- **为什么这样做（Why）**
  - `native/renderer.js` 已经实现了完整的头顶悬浮气泡绘制逻辑（含 `box.ymin` 自动防裁切边界扩展），目前仅用于中键取色显示 `#HEX`。
  - 误触 CapsLock、不清楚当前输入法处于中文还是英文状态，是 Windows 日常高频痛点；同时取色器目前只支持单次 `HEX`，缺乏 `RGB` / `HSL` 和最近色块记录。
- **期望结果是什么样的（Expected Outcome）**
  - **通用气泡引擎**：将 `renderer.js` 的 `bubble` 升级为统一轻提示机制，支持纯文字徽章（如 `CAPS ON`、`中`、`EN`、音量百分比）与「色块 + 文本」组合（如取色 `#EFBD4C`），自动适应宽文字并避免被分层窗口上边缘裁切。
  - **状态轻提示（均提供独立开关，默认可关闭或仅轻量开启）**：
    - `CapsLock` 切换时弹出 `CAPS ON` / `CAPS OFF`（约 1.2s 自动消失）。
    - 前台窗口输入法中/英文状态变化时弹出 `中` / `EN`（约 1.2s 自动消失）。
    - 按下系统音量键时可选弹出简洁音量气泡（`🔊` / `🔇` 状态指示，不读取全局音量时可展示增/减/静音反馈）。
  - **取色器增强**：
    - 设置中可切换复制格式：`HEX`（默认）、`RGB`、`HSL`。
    - 记录最近 8 次取色结果（含颜色值和时间戳），在桌面控制台内展示色块条，点击任意色块即可按当前格式重新复制到剪贴板并弹出轻提示。
- **涉及文件与核心技术方案（Implementation Spec）**
  - `native/Windows.cs`：
    - 添加 `GetKeyState(int vk)` 用于读取 `VK_CAPITAL (0x14)` 状态（只读，无钩子）。
    - 添加 `imm32.dll` 的 `ImmGetDefaultIMEWnd` 与 `user32.dll` 的 `SendMessageTimeout`（`SMTO_ABORTIFHUNG`、超时 ≤50ms、`WM_IME_CONTROL = 0x0283`、`IMC_GETCONVERSIONMODE = 0x0001`）查询前台窗口输入法中英文状态；**严禁使用无超时的 `SendMessage`**，防止卡死窗口拖垮光标主线程。
    - 可按需检测 `IMC_GETOPENSTATUS = 0x0005` 判断 IME 是否处于关闭（英文）状态。
  - `native/App.cs`：
    - 在低频轮询（如 120～200ms 节流）中检查 CapsLock 与 IME 状态变化，首次启用/切换前台窗口时仅更新基线不误弹气泡（防切窗口刷屏）；仅在真正切换时下发气泡消息。
    - 实现 `HEX` / `RGB` / `HSL` 格式化函数及内存中最近 8 条取色历史（可持久化到配置中）。
    - 消息协议扩展：新增 `badge <durationMs> <text>` 或 `badgeColor <hex> <text> <durationMs>`，保持兼容原有 `color <hex>`。
  - `native/renderer.js` & `native/panel.html`：
    - 重构 `bubble` 绘制函数，按 `ctx.measureText(bubble.text).width` 动态计算胶囊宽度 `bw`，并同步扩展 `box.xmin / box.xmax / box.ymin`（防止长文本如 `rgb(239, 189, 76)` 左右或上方裁切）。
    - 面板新增气泡提示开关组、取色格式选择器及「最近取色」色块栏。
- **边界与约束（Constraints）**
  - 绝不安装全局键盘钩子（`WH_KEYBOARD_LL`），避免触发杀毒软件误报与隐私顾虑。
  - IME 检测在部分 UWP/游戏/无输入法窗口可能返回失败，必须静默降级为跳过，不报错、不弹窗、不刷日志。

---

### 任务 T1-4：专注与久坐轻陪伴提醒

- **为什么这样做（Why）**
  - `App.cs` 已经维护了 `activeMs`（仅在启用且非退避时累计的活跃时长），但只用于统计面板，没有在恰当时候给予用户情绪反馈。
  - 相比弹出强打断的系统通知或番茄钟窗口，让光标旁边的小动物“伸个懒腰并轻轻冒泡提醒”更符合 PawCoup “轻陪伴、不打扰”的定位。
- **期望结果是什么样的（Expected Outcome）**
  - 在控制台提供「休息提醒」开关与间隔选项：`关闭`（默认）、`30 分钟`、`45 分钟`、`60 分钟`、`90 分钟`。
  - 计时逻辑：仅在启用、未退避（非全屏游戏/演示/退避名单）、未锁屏时累加；若角色进入 `sleep` 静止状态连续超过 5 分钟，自动认为用户已离开并重置计时。
  - 到达间隔后：触发一次温和动作（`stretch` 或 `affection`）并在头顶显示约 4 秒轻提示气泡（如「伸个懒腰吧」），若音量开启可轻声提示一次；**不弹出任何系统对话框或抢占窗口焦点**。
  - 托盘菜单与控制台显示剩余时间并支持「重新计时」「跳过本次」。
- **涉及文件与核心技术方案（Implementation Spec）**
  - `native/App.cs`：
    - 新增 `breakMinutes`、`breakElapsedMs`、`sleepSinceMs`、`breakCooldown` 字段。
    - 复用现有 `Tick()` 的 `now - lastNow` 增量累加，避免新开定时器。
    - 托盘右键新增「休息计时」子菜单（展示剩余分钟数、「重新计时」、「暂停/跳过本次」）。
  - `native/panel.html` & `native/renderer.js`：
    - 增加「休息提醒」下拉设置项与状态展示，复用 T1-3 的通用气泡显示提醒文案。
- **边界与约束（Constraints）**
  - 提醒默认关闭，避免打扰只想静默使用光标的用户。
  - 全屏退避或锁屏期间不计时、不弹窗、不积累补弹。

---

### 任务 T1-5：结构化配置升级与桌面健壮性加固

- **为什么这样做（Why）**
  - 现有 `settings.txt` 是空格分隔的 5 列文本（`coat scale volume point profile`），无法安全承载阶段 1（自定义热键、三套场景参数、自动切配置规则、气泡开关、取色格式/历史、休息间隔）与阶段 2（自定义毛色、比例微调、配饰搭配、自由创作模式）的新增配置。
  - 在审阅 `native/App.cs` 时发现锁屏消息判断写为 `m.Msg == 0x24b && m.WParam.ToInt32() == 7`，而 Windows 标准 `WM_WTSSESSION_CHANGE` 常量为 **`0x02B1`**（且未处理 `WTS_SESSION_UNLOCK = 8` 恢复），需要一并核对修复；同时需强化 `WM_DISPLAYCHANGE` 多屏混合 DPI 重新计算与 `Guard` 异常恢复提示。
- **期望结果是什么样的（Expected Outcome）**
  - 引入零外部依赖的结构化本地配置文件（推荐使用**分段 INI / 键值文本格式**或手写极简安全 JSON 读写器保存在 `%LOCALAPPDATA%\PawCoupLocal\config.ini` 或 `config.json`），带 `schemaVersion` 字段，支持未来无损扩展。
  - 首次加载若不存在新配置但存在旧 `settings.txt`，自动无损迁移 `coat`、`scale`、`volume`、`point`、`profile` 并保留旧文件备份（不删除用户旧文件）。
  - 所有写入继续使用 `.new` + `File.Replace` + `.bak` 原子写入，解析失败时回退默认值并提示用户，不崩溃退出。
  - 修复 `WM_WTSSESSION_CHANGE` 消息常量（`0x02B1`）并同时处理锁屏（`WTS_SESSION_LOCK = 7`）与解锁/挂起恢复（`WTS_SESSION_UNLOCK = 8`、`PBT_APMRESUMEAUTOMATIC`）；强化 `WM_DISPLAYCHANGE (0x007E)` 跨屏 DPI / `bounds` / `screen` 重置逻辑，以及 `Fault()` 的清晰错误提示（含一键运行恢复系统光标操作）。
- **涉及文件与核心技术方案（Implementation Spec）**
  - `native/App.cs`：
    - 封装独立的配置读写类（如 `AppConfig`），负责默认值、字段校验、旧 `settings.txt` 迁移与原子落盘；建议放于 `native/App.cs` 或同目录新增 `native/Config.cs`（注意：若新增 `.cs` 文件，**必须同步加入 `build.ps1` 的编译文件列表**）。
    - 核对并修正 `WndProc` 中的 `WM_WTSSESSION_CHANGE (0x02B1)`、`WM_POWERBROADCAST (0x0218)`、`WM_DISPLAYCHANGE (0x007E)` 处理逻辑，避免在 `Guard` 尚未释放或窗口销毁过程中重复触发。
  - `native/Windows.cs`：
    - 检查 `Win.Install`、`Win.Restore`、`Guard.Run` 在异常边界下的错误码与清理路径，确保任何失败都能回到安全系统光标状态。
  - `build.ps1`（仅当新增 `.cs` 文件时同步添加源文件路径到 `csc.exe` 命令行）。
- **边界与约束（Constraints）**
  - 禁止引入 `Newtonsoft.Json` 或 `System.Text.Json` 等在 .NET Framework 4.8 默认缺失的外部包。
  - 不要修改 `build.ps1` 的编译参数风格，也不要在 Codex 会话里执行 `build.ps1 -Check` 或 `-GifTest`。

---

## 三、阶段 2（P1）：个性化工坊、3D 配饰、轻养成与角色扩展解耦

阶段 2 充分利用 PawCoup “程序化 3D 骨架 + WASM 实时光栅化” 的天然优势，用极低的美术成本大幅提升角色新鲜感、留存率与后续扩充效率。

---

### 任务 T2-1：参数化毛色主题与外观工坊（零建模成本换肤）

- **为什么这样做（Why）**
  - `site/forms.js` 已经将每只动物的配色抽象为 6 个通道（`fur`、`shade`、`cream`、`dark`、`pink`、`nose`）以及 `head`/`body`/`ear`/`paw`/`limb`/`step` 比例数组，具备极强的换肤潜力。
  - 通过非破坏性覆盖层开放换色与微调，无需额外 Blender 建模即可让 9 只动物瞬间衍生成数十种风格（例如雪地白狐风小熊猫、三花/玄墨感配色、樱花粉小猪、节日限定配色），并且支持配方 JSON 导入/导出分享。
- **期望结果是什么样的（Expected Outcome）**
  - 新增共享模块 `site/customize.js`，同时接入网页工作室与 Windows 桌面端：
    1. 为每只动物提供 **3～4 套精心调校的官方毛色预设**（含至少 1 套与阶段 2 成就联动的限定配色，在 T2-3 标记解锁条件；默认值保持与 `forms.js` 100% 一致）。
    2. 开放 **6 通道自定义取色器**（`fur` / `shade` / `cream` / `dark` / `pink` / `nose`）及**安全范围比例微调**（例如头尺寸 `0.90～1.15`、身体胖瘦 `0.88～1.12`、耳朵大小 `0.85～1.18`，严格限幅避免穿模或截断）。
    3. 支持「一键还原默认」以及「导出/导入配方 JSON」（带 schema 校验、非法颜色/越界数值安全拒绝或钳制）。
  - 网页端（互动乐园、动作图鉴、**表情贴纸 PNG/WebP 导出**）与桌面端（预览舞台 + 实时桌面分层光标）均实时呈现当前外观并各自持久化（网页用 `localStorage` 前缀 `pawcoup.`，桌面用结构化配置）。
- **涉及文件与核心技术方案（Implementation Spec）**
  - **新增 `site/customize.js`**：
    - 导出 `window.PawCustomize`：管理预设表、覆盖层合并函数 `resolveAnimal(id, baseAnimal, override)`、比例安全钳制、配方校验与序列化/反序列化。
    - 严格避免修改 `window.PawForms` 原始对象（返回浅拷贝与派生数组），确保切换或重置零残留。
  - `site/rig.js`：
    - 提供获取当前有效外观参数的方法（如 `PawRig.effective(id)` 或在 `solve()` / `draw()` 中读入覆盖后的颜色与尺寸），默认无覆盖时输出与基线**完全等价**。
  - `site/sculpt.js`：
    - 审阅并确认各物种主毛色、阴影色、腹部浅色、耳/爪深色、腮红粉色、鼻头色是否正确引用 `r.a`（`fur`/`shade`/`cream`/`dark`/`pink`/`nose`）；对影响换色的明显硬编码主色适当改为基于 `r.a` 派生，保留表情符号/黑瞳/高光/道具本身固定色。
  - 接入双端：
    - `site/index.html`（在 `forms.js` 之后、`rig.js` 之前或 `motion.js` 之前按依赖顺序引入 `customize.js`）。
    - `site/app.js`、`site/style.css`（新增轻量的「外观」弹窗/抽屉，不破坏现有顶部导航和方形展示布局）。
    - `native/panel.html`（新增 `{{CUSTOMIZE}}` 占位符及外观抽屉 UI）、`native/App.cs:Content()`（替换 `{{CUSTOMIZE}}` 并读写配置）、`native/renderer.js`（同步外观到预览舞台与桌面光标）。
- **边界与约束（Constraints）**
  - 严禁修改 `site/forms.js` 中 9 只动物的原始数值。
  - `site/customize.js` 内严禁出现 `</script` 字面量。
  - 比例微调必须钳制在安全区间，防止超出 `paint.js` 包围盒或造成四肢明显脱离躯干。

---

### 任务 T2-2：3D 骨骼挂件 / 配饰系统

- **为什么这样做（Why）**
  - `site/structure.js` 已经为每只动物精确输出了 `head`、`headYaw`、`headSpin`、`onHead`、`chest`、`pelvis` 等 3D 变换基准；`site/paint.js` 的 `family === 4` 原生支持“不参与地面最低点 `low` 抬高计算”的独立 3D 体积道具。
  - 把配饰直接挂入 `sculpt.js` → `paint.js` 同一条 WASM 渲染管线，可以天然获得**真实 3D 旋转透视、正确的前后遮挡关系与统一白色外描边**，视觉质感远超 2D 贴纸覆盖。
- **期望结果是什么样的（Expected Outcome）**
  - 新增共享模块 `site/accessories.js`，按 **3 个互斥槽位**管理配饰（每个槽位同时佩戴 1 件或 `none`）：
    - **头顶（`head`）**：贝雷帽、小皇冠、头顶小芽（两片嫩叶）、小花、圣诞帽（红色绒球帽）等。
    - **眼部（`face`）**：圆框眼镜、酷酷墨镜等。
    - **颈部（`neck`）**：红围巾、小领结等。
  - 至少实现 **6 款跨全部 9 只动物自适应**（依据 `r.a.head`、`r.a.body`、`r.a.ear`、`r.bird`、`r.bun`、`r.pig` 等尺寸自适应锚点与缩放）的精致 3D 配饰，且**每款配饰控制体数量严格 ≤ 12 个**（保证总控制体远低于 `paint.js` 的 `capacity = 640`）。
  - **防穿模与动画联动**：在翻滚团身（`p.curl > 0.35`）或深度缩身时平滑缩小/淡出隐藏配饰，避免头顶帽饰穿入球体或地面。
  - 支持可选**「节日自动装扮」开关**（纯本地按系统日期判断，例如春节/情人节/圣诞节等节日窗口自动给出推荐配饰建议，用户手动摘除则以用户选择为准）。
  - 网页工作室（含图鉴和透明 PNG/WebP 贴纸）与 Windows 桌面光标全部同步渲染并持久化。
- **涉及文件与核心技术方案（Implementation Spec）**
  - **新增 `site/accessories.js`**：
    - 定义 `window.PawAccessories`：含配饰元数据列表（ID、名称、槽位、节日标记、关联成就解锁 key）、当前装备状态、以及 `emit(r, p, activeSlots, helpers)` 绘制入口（通过 `family = 4` 提交椭球/胶囊体到 `sculpt` 回调）。
    - 利用 `r.onHead(...)`、`r.head`、`r.headSpin`、`r.chest` 计算锚点，针对兔子长耳（`ear[1]` 较高）和鸭/鸡圆头无外耳做好位置避让。
  - `site/sculpt.js`：
    - 在主体与道具建模末尾调用 `PawAccessories.emit(...)`（判空保护，确保模块未加载时也不报错），传入 `oval`/`orb`/`span`/`tube`/`color` 辅助函数；**不计入 `continuity.cjs` 躯干连通性误报**（使用 `family = 4` 独立道具标记，与竹子/瓜子/手机同级）。
  - 接入双端：`site/index.html`、`site/app.js`、`site/style.css`、`native/panel.html`（`{{ACCESSORIES}}`）、`native/App.cs:Content()`、`native/renderer.js`。
- **边界与约束（Constraints）**
  - 单款配饰控制体 ≤ 12 个；同时佩戴 3 槽位总增量 ≤ 36 个，避免触发 `paint.js` 的 `Too many surface controls`（640 上限）。
  - 所有配饰必须使用 `family = 4`，确保不会影响脚底接地 `low` 计算。
  - 同样严禁在 JS 代码或注释中出现 `</script` 字面量。

---

### 任务 T2-3：互动足迹升级：轻亲密度成长、图鉴成就与解锁体系

- **为什么这样做（Why）**
  - 目前 [App.cs](file:///d:/work/overcode/PawCoup/native/App.cs) 已经统计了 `days`、`sessions`、`activeMin`、`clicks`、`wheel`、`picks`、`gifs` 以及触发过的动作集合 `observed`（`pose_*`），但仅以纯文本列表形式展示在「互动足迹」弹窗中，缺乏正向情绪反馈。
  - 通过克制、纯本地、无焦虑打卡压力的“轻亲密度 + 成就解锁”，可以和 T2-1（限定毛色）与 T2-2（限定配饰）形成闭环，让用户在使用过程中自然发现新彩蛋。
- **期望结果是什么样的（Expected Outcome）**
  - **分角色亲密度（Lv.1～Lv.10）**：基于现有 `stats.txt` 增量扩展记录各动物的陪伴分钟数与互动次数，使用平缓的升级曲线（Lv.1 初始 → Lv.10 长期陪伴），不惩罚断签、无疲劳度衰减。
  - **成就徽章系统（12～16 个）**：覆盖初次见面、触发全部 18 种动作、首次滚轮连翻、首次取色、首次录制 GIF、尝试换色/配饰、陪伴天数/时长里程碑、体验多只不同伙伴等。
  - **温柔解锁反馈**：达成成就或亲密度升级时，仅在头顶弹出约 3.5s 的精致气泡通知（如「已解锁 · 小皇冠」），不弹窗打断操作。
  - **自由创作模式开关**：在外观/档案面板提供一个清晰开关，开启后**立即解锁全部限定毛色与配饰**，尊重只想直接创作或截表情包的用户，绝不强行卡功能。
  - **成长档案弹窗升级**：升级桌面控制台「互动足迹」弹窗，展示当前伙伴亲密度进度条、全伙伴收集进度、18 动作图鉴徽章墙与成就达成列表。
- **涉及文件与核心技术方案（Implementation Spec）**
  - `native/App.cs`：
    - 向后兼容扩展 `stats.txt` 键值（例如 `petMin_<id>`、`petHits_<id>`、`ach_<id>`、`customTries`、`comboCount`），保留旧键读取逻辑。
    - 集中定义成就判定表与亲密度等级计算函数，在 `Tick()` 落盘/状态变化节点节流判定（避免每帧遍历）；新解锁项同步下发气泡通知与 `unlocks` JSON。
    - 支持 `freeCreate`（自由创作模式）开关存入配置。
  - `site/customize.js` & `site/accessories.js`：
    - 在部分预设配色和配饰元数据中标注可选 `unlockKey`（默认网页端开放全量体验或提供同款自由切换，桌面端默认按成就解锁并受 `freeCreate` 控制）。
  - `native/panel.html` & `native/renderer.js`：
    - 重构「互动足迹」对话框为分区视觉档案（总览卡片 + 亲密度进度条 + 动作徽章网格 + 成就列表 + 自由创作模式开关）。
- **边界与约束（Constraints）**
  - 100% 本地统计，无排行榜、无联网同步、无每日强制打卡/清零惩罚。
  - 严格兼容旧版 `stats.txt`（升级后旧数据不得丢失或归零）。

---

### 任务 T2-4：角色扩展解耦与新伙伴接入范式（含示范新角色）

- **为什么这样做（Why）**
  - 当前增加一只新动物需要在多个文件手动同步硬编码列表：`App.cs:allCoats`、`native/renderer.js` 的 `steps`/`wings`、`site/rig.js` 的 `labels`/`reactions`/`greetings`、`site/structure.js` 的 `radius`、`site/stickers.js` 的 `moments`/`yaw`、`site/app.js` 的动作文案等。漏改任意一处就会在桌面启动时被 `loaded` 校验直接拒收。
  - 把元数据收拢到单一注册表，并消除宿主层写死的动物数量限制，才能让 PawCoup 持续稳健地接入新伙伴与社区贡献。
- **期望结果是什么样的（Expected Outcome）**
  - **单一元数据注册表**：在 `site/rig.js`（或独立共享 `site/catalog.js`）中统一维护每只动物的 `id`、`label`、`signature`、`voice`、`reaction`、`peak`、`affection`、`warmPeak`、`walkLabel`、`limbLabel`、`rollRadius`、`stickerMoment`、`stickerYaw`、`sitScale` 等元数据。
  - **解除宿主层硬编码**：
    - `native/renderer.js` 不再手写 `steps` / `wings` 等角色判断，统一从共享元数据读取。
    - `native/App.cs` 不再写死 9 动物数组 `allCoats` 并强制字符串全等校验，改为接收 `loaded <csv>` 动态注册合法角色 ID 集合（含格式校验：仅允许小写字母/数字/下划线且非空、防重复）。
    - `site/stickers.js` 直接读取共享元数据里的 `stickerMoment` 与 `stickerYaw`。
  - **新增 `docs/ADDING_ANIMAL.md`**：简明写清新增一只动物的完整步骤（比例、元数据、骨架、曲面、动作、贴纸取帧、本地校验清单）。
  - **示范性接入 1 只新伙伴（建议 `cat` 经典小猫 或 `capybara` 水豚）**：
    - 以**非破坏性附加方式**注册其基准参数（不改写 `site/forms.js` 中原有 9 只动物，可在新注册模块或 `catalog.js` 中附加）。
    - 完整打通骨架（含专属尾巴与耳朵形态）、曲面、招牌动作/小剧场/撒娇及元数据，在网页端与桌面端实时渲染均可选择使用。
    - **不生成**该新角色的静态 `.cur`/`.ani` 光标文件或 `.blend` 文件（由后续人工审查测试阶段统一导出与验收），并在 `App.cs` 的「指针文件」或说明中避免因缺少预生成静态 `.cur` 而报错。
- **涉及文件与核心技术方案（Implementation Spec）**
  - `site/rig.js`（以及可选新文件 `site/catalog.js`，若新增需同步双端引入）、`site/structure.js`、`site/sculpt.js`、`site/motion.js`、`site/stickers.js`、`site/app.js`。
  - `native/renderer.js`、`native/App.cs`（以及 `native/panel.html` 如果新增 `catalog.js`）。
  - `docs/ADDING_ANIMAL.md`（新建）。
- **边界与约束（Constraints）**
  - 确保原有 9 只动物的 ID、顺序、比例、配色与默认动作表现完全保持不变。
  - **严禁运行** `export.cjs`、`stickers.cjs` 或 `preview.cjs` 去修改/新增 `cursors/` 或 `checks/` 下二进制文件。
  - 新伙伴元数据清晰标注静态指针导出状态，方便后续人工验收时一键补齐 `cursors/`。

---

## 四、推荐实施顺序与 Git 提交规范

请严格按以下顺序串行实施，**每个任务完成后单独提交一个 commit**：

| 顺序 | 任务 | 推荐 Commit Message |
| --- | --- | --- |
| 1 | T1-1 | `feat(desktop): add visual settings center for gestures, deny list, and hotkey` |
| 2 | T1-2 | `feat(desktop): add tray quick controls and auto-profile switching` |
| 3 | T1-3 | `feat(desktop): add status bubbles for caps/ime/volume and color picker history` |
| 4 | T1-4 | `feat(desktop): add gentle focus and break reminders` |
| 5 | T1-5 | `refactor(desktop): upgrade structured config storage and harden session/dpi recovery` |
| 6 | T2-1 | `feat(studio): add parametric coat presets, custom palette, and recipe import/export` |
| 7 | T2-2 | `feat(rig): add 3D bone-attached accessory system across web and desktop` |
| 8 | T2-3 | `feat(desktop): upgrade interaction stats into affinity levels and achievements` |
| 9 | T2-4 | `refactor(rig): centralize animal catalog and add sample new partner` |

### 分支与交付要求

1. **分支操作**：从最新 `main` 创建并切换到 `feat/phase1-2-roadmap`，全程只在 `feat/phase1-2-roadmap` 上提交。
2. **推送方式**：全部完成后执行 `git push -u origin feat/phase1-2-roadmap`，**不要合并到 `main`，也不要强推**。
3. **最终审查交接报告**（在 Codex 最终回复中输出）：
   - 逐任务列出的修改文件与核心设计决策；
   - **全部新增文件路径清单**（供团队更新 `package.ps1` 清单）；
   - 需要人工审查时重点关注的边界点（如 Win32 `SendMessageTimeout`、热键冲突降级、`WM_WTSSESSION_CHANGE` 常量、控制体数量估算、`site/forms.js` 零破坏确认、`</script` 零出现确认）；
   - 建议人工团队后续执行的测试与验收清单（由人工负责运行，Codex 不执行）。
