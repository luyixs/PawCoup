# PawCoup

让九只小动物跟着鼠标走。轻摇鼠标，小熊猫站起来举爪。点一下线球，它反而吓到自己。长按空白处，它会凑过来和你击掌。

![第一排扭臀，第二排摆尾，第三排团身前滚翻](media/mobility.gif)

[九只一起前滚翻](media/forward-roll.gif) · [翻过来时的九张脸](media/roll-faces.gif) · [实时输入与慢动作](media/locomotion.mp4) · [调整前后同机位对照](media/gait-comparison.png) · [前后对照视频](media/motion-comparison.mp4)

向上或向下拨滚轮，伙伴会低头、收爪，顺着鼻尖的方向翻一圈。持续滚动时保持团身，停下后展开脚掌，落地再弹一下。大熊猫、小猪和仓鼠走路时，重心会跟着支撑脚换边。小熊猫的环尾扫过身侧，泰迪犬快速摇尾，河狸的扁尾贴近地面摆动。

## 先找一只伙伴

- **看表情**　双击 [Expressions.html](shortcuts/Expressions.html)。选「小剧场」「撒娇」「招牌动作」或「日常」。点大图暂停，选中喜欢的一帧，再点「保存贴纸」。播放时默认保存精选帧。静态图为 512 × 512 透明 PNG，「保存动图」导出 384 × 384 透明循环 WebP。
- **玩一会儿**　双击 [Play.html](shortcuts/Play.html)。点线球逗它，长按空白处让它撒娇，也可以按 **R** 或 **H**。拖动线球和便笺时它会伸懒腰。网页里的便笺只在页面内操作。
- **当电脑光标用**　完整解压 Windows x64 便携包，打开 `PawCoup.exe`，选择角色并预览。点「启用系统光标」后开始跟随。**Ctrl + Alt + F10** 可恢复。请保留同目录下的 DLL、native、site 和 cursors。
- **逐帧看动作**　从贴纸页点「逐帧查看」打开相同姿势，或双击 [动作图鉴](shortcuts/Sprite%20sheet.html)。拖动画面旋转，切换八个朝向、三档速度、骨骼或剪影，点「保存贴纸」导出当前角度。也可以打开 [骨骼演示](shortcuts/Mechanism.html)。

## 一只动物的三种表演

![每只伙伴的日常、小剧场和撒娇表情](media/portraits.png)

| 伙伴 | 招牌动作 | 小剧场 | 撒娇 |
| --- | --- | --- | --- |
| 大熊猫 | 抱竹开饭 | 吃撑打嗝 | 给个抱抱 |
| 小熊猫 | 举爪威慑 | 吓到自己 | 击个掌 |
| 河狸 | 搓脸揉肚 | 捂脸偷看 | 把心给你 |
| 兔子 | 竖耳探听 | 耳朵捉迷藏 | 长耳比心 |
| 仓鼠 | 捧籽鼓腮 | 快憋不住 | 分你一颗 |
| 泰迪犬 | 俯身邀玩 | 歪头听你 | 飞扑贴贴 |
| 小猪 | 拱地抱臂 | 跺脚哼哼 | 夸得脸红 |
| 小鸭子 | 拍翅踏步 | 越刷越气 | 送个飞吻 |
| 小鸡 | 探头啄米 | 一个喷嚏 | 开心起飞 |

![撒娇动作](media/affection.gif)

[小剧场动图](media/expressions.gif) · [招牌动作动图](docs/animals.gif) · [12 秒动作合辑](media/reel.mp4) · [小熊猫与兔子近景](media/flow.mp4) · [动作参考](docs/behavior.md)

## 桌面和鼠标

![桌面控制台](media/panel.png)

| 操作 | 反馈 |
| --- | --- |
| 慢移、快速移动、停留、重新移动 | 走路、跑动、坐下后入睡、醒来 |
| 左键、右键、中键 | 左爪、右爪、双爪。小猪抬蹄，鸟类展翅 |
| 拖动、滚轮、轻摇、快速大幅摇动 | 伸展、团身前滚翻、招牌动作、转圈摔倒 |
| 桌面双击左键、侧键 1、侧键 2 | 默认触发招牌动作、转圈、叫声 |
| 桌面原地按住中键约半秒 | 读取指针下的屏幕颜色，将 HEX 值写入剪贴板 |
| 桌面控制台录制 GIF | 捕获角色图层约 3 秒，保存到系统「图片」目录下的 PawCoup |

桌面控制台可点播「前滚翻」。在预览区滚动鼠标也能试，系统光标可以保持原样。若想用侧键 2 触发表情，在 `%LOCALAPPDATA%\PawCoupLocal\gestures.txt` 中写一行 `xb2=reaction` 或 `xb2=affection`，然后点「手势规则」重读。鼠标操作仍会传给当前程序，包括右键菜单和侧键导航。长按空白处、点线球与 R/H 仅在互动网页内生效。

桌面版临时替换普通选择、链接、忙碌和后台工作四类指针，动物图层跟随输入。文本和调整尺寸等指针保留原有形状。点击位置以小圆点为准。遇到异常退出可运行 `Restore.cmd`，必要时在鼠标属性里重新应用当前方案。部分应用会自行绘制光标。详见[使用说明](docs/使用说明.txt)。

也可以只用 [cursors](cursors) 里的 64 × 64 指针文件。每只动物有一个 CUR 和待机、行走、跑步、前滚翻、等待、招牌动作、小剧场、撒娇八个 ANI。行走、跑步和前滚翻按 Windows 的 1/60 秒单位逐帧采样。单独选择 ANI 时只循环该段动画。下图直接解码自导出文件。

![64 像素光标](media/actual-size.png)

## 制作和构建

[Blender 工程与制作方法](art/README.md) · [关节图](media/bones.png) · [八方向行走](media/angles.png) · [轮廓](media/outline.png) · [验证记录](docs/REPORT.md)

网页在本地直接打开即可。浏览器需要支持 Canvas 和 WebAssembly，导出动图还需要 WebP 编码。仓库根目录和 `site/` 都能用作静态站点入口。从根目录发布时保留 `.nojekyll` 和本地字体。可以用 `index.html?pet=rabbit&clip=affection#expressions` 直接进入兔子的长耳比心。

在本地浏览器打开 [侧面看熊猫前滚翻](site/index.html?pet=panda&clip=roll&dir=2&speed=0.5#sheet)、[从背后看小猪走路](site/index.html?pet=pig&clip=walk&dir=4#sheet) 或 [慢放小熊猫摆尾](site/index.html?pet=redpanda&clip=idle&dir=5&speed=0.5#sheet)。方向参数从 0 到 7，每档 45 度。播放速度可用 1、0.5 或 0.25。加上 `frame` 可以停在指定帧，帧号从 1 开始。试试[第 17 帧的河狸眨眼](site/index.html?pet=beaver&clip=roll&dir=0&frame=17#sheet)，暂停时切换动物，可以比较它们同一瞬间的表情。

Windows 构建使用 .NET Framework 4.8、64 位 C# 编译器和 WebView2 Runtime。源码带有预生成的指针和图标，桌面构建无需 Node.js。

```powershell
.\scripts\restore-webview.ps1
.\scripts\build.ps1 -Check
.\scripts\build.ps1 -GifTest
```

恢复脚本从 NuGet 下载固定版本的 Microsoft.Web.WebView2，校验 SHA-256 后仅提取三份 DLL。可用 `-Package 本地文件路径` 离线恢复。WebView2 Runtime 需另行准备。构建生成根目录下的 `PawCoup.exe`，检查模式使用离屏窗口。

网页测试和素材生成使用 Node.js 20 以上、npm 10 以上及默认路径下的 Microsoft Edge。生成 GIF 和 MP4 需要 FFmpeg。更改 `art/studio/skin.ts` 后先运行 `npm run build:skin`。改动角色后可运行下列命令。

```powershell
npm ci
npm run cursors
npm test
npm run test:full
npm run gallery
npm run motion
npm run stickers
npm run stickers:check
.\scripts\build.ps1 -Check
.\scripts\package.ps1 -OutputDirectory .\release -IncludeStickers
```

运行 `npm run bench` 可测本机两种尺寸的绘制耗时。如果保留了上一版 PawCoup 的完整 `site` 文件夹，给 `npm run bench` 或 `npm run motion` 加上 `-- --before "上一版的 site 路径"`，即可对测或生成同角度对照。省略旧版路径时会保留现有对照文件。

打包会校验每个归档文件的哈希，输出源码、Windows、独立网站和贴纸四个包。若不需要贴纸包，可跳过两条 stickers 命令和 `-IncludeStickers` 参数。重复打包请指定新的输出目录。每组贴纸含透明 PNG、WebP 和 240 × 240 GIF，四个系列共 108 个文件。

## 本地数据与第三方文件

桌面设置、统计、手势规则和 WebView2 缓存保存在 `%LOCALAPPDATA%\PawCoupLocal`。音效与登录启动默认关闭，音效由本地代码合成。迁移程序前请先关闭启动项。网页用浏览器本地存储记录选择。项目没有数据上传接口。

字体 Figtree 附 [OFL](site/fonts/Figtree-OFL.txt)。WebView2 SDK 文件附 [Microsoft 声明](docs/WebView2-LICENSE.txt)。公开的观察资料见动作参考链接。交付包不包含外部照片、视频、表情包或音轨。
