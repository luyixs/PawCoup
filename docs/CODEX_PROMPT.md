# 给 Codex 的开发任务提示词（阶段 1～阶段 2）

请严格按以下提示词执行：

```text
你是 PawCoup 项目的高级开发工程师。请先完整阅读仓库中的 `docs/ROADMAP_PHASE1_2.md`，以及其中涉及的核心源码（`native/App.cs`、`native/Windows.cs`、`native/panel.html`、`native/renderer.js`、`site/index.html`、`site/forms.js`、`site/rig.js`、`site/structure.js`、`site/sculpt.js`、`site/paint.js`、`site/motion.js`、`site/stickers.js`、`site/app.js`、`build.ps1`）。

【目标】
基于当前 `main` 分支最新提交，切出新分支 `feat/phase1-2-roadmap`，严格按照 `docs/ROADMAP_PHASE1_2.md` 中的任务顺序，完成阶段 1 到阶段 2 的全部代码开发：
T1-1 → T1-2 → T1-3 → T1-4 → T1-5 → T2-1 → T2-2 → T2-3 → T2-4

【必须遵守的硬性禁止项】
1. 不要做任何测试！严禁运行 `npm test`、`npm run test:full`、`npm run bench`、`check-site.cjs`、`checks/*.cjs`、`.\build.ps1 -Check`、`.\build.ps1 -GifTest`、Playwright、Blender 验证脚本等任何测试或验证命令。
2. 不要做任何打包或素材重生成！严禁运行 `.\package.ps1`、`export.cjs`、`preview.cjs`、`stickers.cjs`、`npm run cursors`、`npm run gallery`、`npm run motion`、`npm run stickers`、`npm run build:skin`。
3. 不要修改或新增任何二进制资产文件（`*.blend`、`*.cur`、`*.ani`、`*.png`、`*.gif`、`*.mp4`、`*.woff2`、`*.ico`）。
4. 不要直接向 `main` 分支提交或合并代码，不要强推。

【架构与代码质量红线】
1. 100% 本地离线，保留 `native/panel.html` 的严格 CSP（`connect-src 'none'`），不引入任何外部 CDN 或新增 .NET 第三方 NuGet 包（C# 仅使用 .NET Framework 4.8 BCL 与现有 WebView2 DLL）。
2. 凡新增 `site/` 共享 JS 模块，必须同时接入：`site/index.html`、`native/panel.html` 占位符、`native/App.cs` 的 `Content()` 替换逻辑；若新增 `native/*.cs` 文件，必须同步加入 `build.ps1` 的编译列表。
3. 所有会内联进 `native/panel.html` 的 JS 文件（代码和注释中）严禁出现 `</script` 字面量（`App.cs:Script()` 会抛异常）。
4. 不要破坏性修改 Blender 生成源 `site/forms.js` 中原有 9 只动物的数据，毛色预设/比例微调/示范新角色都采用非破坏性覆盖或附加注册。
5. 保持高性能与系统光标安全底线：保持 `MotionTick = 15`，不在高频轮询中使用阻塞调用（IME 检测必须用 `SendMessageTimeout`），不安装全局键盘钩子；3D 配饰必须使用 `family = 4` 且单款控制体 ≤ 12 个（远低于 `paint.js` 的 `capacity = 640`）；保留 `Guard` 子进程安全恢复与不改注册表光标方案的机制。
6. 旧本地文件（`settings.txt`、`stats.txt`、`deny.txt`、`gestures.txt`）必须向后兼容/自动无损迁移，并继续采用 `.new` + `File.Replace` + `.bak` 原子写入。
7. 原有 9 只动物的默认外观、ID、顺序、动作表现必须保持兼容；新任务 T2-4 的示范新角色不生成 `.cur`/`.ani`/`.blend`。

【Git 提交与交付要求】
1. 先从最新 `main` 创建并切换到分支 `feat/phase1-2-roadmap`。
2. 每完成一个任务（T1-1 到 T2-4）就单独创建一个清晰、规范的 git commit（参考任务书第四节推荐的 commit message），共 9 个逻辑清晰的 commit。
3. 全部开发完成后，仔细通读检查一遍自己改动的代码（语法、括号、变量引用、占位符一致、无 `</script` 字面量、无遗留调试代码、无误改二进制文件），仅执行 `git status` / `git diff --stat` 等只读 git 检查。
4. 将功能分支推送到远端：`git push -u origin feat/phase1-2-roadmap`。
5. 最后输出一份面向人工 Code Review 的《变更清单与审查重点》，包含：
   - 分支名与 9 个 commit 列表；
   - 按任务归纳的改动文件与核心设计决策；
   - 全部新增文件清单（提醒团队后续更新 `package.ps1` 清单）；
   - 需要人工重点审查的风险点与后续人工测试验收建议清单。

现在请先阅读 `docs/ROADMAP_PHASE1_2.md` 并开始实施。
```
