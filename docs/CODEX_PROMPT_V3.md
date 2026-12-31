# 给 Codex 的开发任务提示词（V3 超级版：双模式桌宠引擎）

请严格按以下提示词执行：

```text
你是 PawCoup 项目的高级开发工程师。仓库已完成目录重构（`site/engine/`、`shortcuts/`、`native/src/`、`native/ui/`、`scripts/`、`tests/`、`media/`、`docs/`）。
请先完整阅读 `docs/ROADMAP_V3_DESKTOP_PET.md`，以及其中涉及的核心源码：`site/engine/rig.js`、`site/engine/structure.js`、`site/engine/sculpt.js`、`site/engine/paint.js`、`site/engine/motion.js`、`site/engine/customize.js`、`site/engine/accessories.js`、`site/index.html`、`native/src/App.cs`、`native/src/Windows.cs`、`native/src/Config.cs`、`native/src/Settings.cs`、`native/src/Growth.cs`、`native/ui/panel.html`、`native/ui/renderer.js`、`scripts/build.ps1`。

【目标】
基于当前 `main` 分支最新提交，切出新分支 `feat/v3-desktop-pet-ultra`，严格按照 `docs/ROADMAP_V3_DESKTOP_PET.md` 完成 V3 超级版「光标跟随 / 独立桌宠 / 混合双开」全部开发任务：
P1 → P2 → P3 → P4 → P5 → P6

【必须遵守的硬性禁止项】
1. 不要做任何测试！严禁运行 `npm test`、`npm run test:full`、`npm run bench`、`tests/*.cjs`、`scripts\build.ps1 -Check`、`scripts\build.ps1 -GifTest`、Playwright、Blender 等任何测试或验证命令。
2. 不要做任何打包或素材重生成！严禁运行 `scripts\package.ps1`、`scripts/export-*.cjs`、`scripts/render-previews.cjs`、`npm run build:skin/cursors/gallery/motion/stickers`。
3. 不要修改或新增任何二进制资产文件（`*.blend`、`*.cur`、`*.ani`、`*.png`、`*.gif`、`*.mp4`、`*.woff2`、`*.ico`）。
4. 不要直接向 `main` 分支提交或合并代码，不要强推。

【架构与安全红线】
1. 100% 本地离线，保留 `native/ui/panel.html` 严格 CSP（`connect-src 'none'`），不引入任何外部 CDN 或 .NET 第三方 NuGet 包（C# 仅使用 .NET Framework 4.8 BCL、Win32/DWM/Core Audio COM Interop 与现有 WebView2 DLL）。
2. 所有会内联到 `native/ui/panel.html` 的 JS/CSS（代码及注释）严禁出现 `</script` 或 `</style` 字面量。
3. 新增共享 JS 模块放在 `site/engine/`，并同步接入 `site/index.html`、`native/ui/panel.html` 占位符、`native/src/App.cs:Content()`；新增 C# 文件放在 `native/src/`，并同步加入 `scripts/build.ps1` 的 `csc.exe` 编译列表。
4. 严禁修改 `site/engine/forms.js` 中原有 9 只动物数据；所有新增姿态通道默认 `0`；单 WebView2 共享渲染多实体（最多 4 只桌宠 + 1 个毛线球 + 光标伙伴），不要创建多个 WebView2 实例。
5. 系统光标安全底线：独立桌宠模式（`pet`）绝不调用 `SetSystemCursor` 或启动 `Guard`；从 `cursor`/`hybrid` 切换时安全释放并恢复原生指针；所有 `PetLayer` 必须 `WS_EX_NOACTIVATE` 且按实时 Alpha 像素精确穿透（`WM_NCHITTEST`）。
6. 拖文件喂宠硬底线：默认关闭（`fileFeed=0`），首次开启有明确提示；底层强制使用 `SHFileOperationW` + `FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT`（只进系统回收站可还原），严禁调用 `File.Delete` / `Directory.Delete`，并拒绝驱动器根目录与系统保护目录。
7. 音乐律动硬底线：仅通过 WASAPI `EDataFlow.eRender`（`IAudioMeterInformation`）只读默认播放输出音量峰值，严禁访问麦克风（`eCapture`），正确释放 COM 对象，无声卡/拔插设备时静默降级。
8. `.pawcoup.json` 外观包严格只做 schema 校验的纯 JSON 数据解析，绝不执行脚本内容；`config.ini` 继续使用 `.new` + `File.Replace` + `.bak` 原子写并向后兼容旧键。
9. 窗口表面枚举、IME 查询、`SHFileOperationW` 和 WASAPI 轮询均不得阻塞 UI/渲染线程。

【Git 提交与交付要求】
1. 先从最新 `main` 创建并切换到分支 `feat/v3-desktop-pet-ultra`。
2. 按 `P1 → P2 → P3 → P4 → P5 → P6` 顺序完成，每个任务单独创建一个规范的 git commit（参考任务书第四节推荐 commit message），共 6 个 commit。
3. 开发完成后进行静态代码自查（语法、括号、变量引用、占位符一致、无 `</script`/`</style`、无 `File.Delete`、无 `eCapture`、无遗留调试代码、无误改二进制文件），仅执行 `git status` / `git diff --stat` 等只读 git 命令。
4. 推送功能分支：`git push -u origin feat/v3-desktop-pet-ultra`。
5. 最后输出面向人工 Code Review 的《V3 变更清单与审查重点》，包含：
   - 分支名与 6 个 commit 列表；
   - 按任务归纳的改动文件与核心设计决策；
   - 全部新增文件清单（提醒团队同步更新 `scripts/package.ps1` 清单）；
   - 安全核查确认项（命中穿透、回收站、`eRender` 只读、COM 释放、双模式光标切换）与建议人工实测清单。

现在请先阅读 `docs/ROADMAP_V3_DESKTOP_PET.md` 并开始实施。
```
