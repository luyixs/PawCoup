# 给 PawCoup 增加一位伙伴

水豚 `capybara` 是只用源码接入的例子。实时光标、控制台、互动乐园、动作图鉴和透明贴纸都使用共享骨架。静态指针独立交付。

## 1. 确定尺寸与身份

- 在 `site/engine/rig.js` 中追加独立的形体对象，或从已经审核的 Blender 导出数据读取。不要直接改写 `site/engine/forms.js` 或给 `PawForms` 赋新属性。
- 本地轴为 X 左右、Y 向上、Z 朝鼻尖。`head`、`body` 是半轴，`ear` 是正侧耳根的局部坐标，`paw`、`limb` 控制掌与肢体尺寸，`step` 是髋高、步幅、整体显示比例。补齐六个十六进制颜色通道。
- 在同文件的 `catalog` 末尾加一项。保留已有 ID 和顺序。使用不重复的 `[a-z0-9_]+` ID。提供 `form` 或同名测量数据，填写中文名、三段表演名称、叫声、步态和肢体标签。`limbNoun` 存动作名里的名词，`limbLabel` 存按钮文案，`limb` 保留给骨骼尺寸。长耳伙伴可覆盖 `tall`、`sitScale`、`iconScale`。
- `rollRadius` 用模型单位，`walk`、`run` 用秒。`call` 按频率、时长、次数和可选波形填写。`captures` 为桌面离屏检查的五个局部帧号，依次为招牌、小剧场、撒娇、行走、前滚翻，范围 0 到 98，每帧 33 毫秒。不要将这些帧号当作贴纸帧号。
- 新伙伴先标记 `staticCursors: false`。静态指针完成单独导出与验收后才改为 true。桌面通过 `loaded` 和 `partners` 注册，不用维护第二份 C# 名单。

## 2. 绑定角色

1. 在 `site/engine/structure.js` 的 `solve` 中处理耳根、中段和末端、尾巴曲线、脚掌着地和专属手部接触。头部坐标经 `onHead` 转换，尺寸微调由 `headSpin` 统一应用。水豚用很短的尾根与小圆耳。
2. 在 `site/engine/sculpt.js` 复用连续躯干和四肢，补足耳、尾、眼距、口鼻和道具。头部局部半轴取 `a.localHead || a.head`。装饰体用 family 4，每件至多 12 个控制体。头顶道具与帽子争位时在 `site/engine/accessories.js` 处理避让。
3. 在 `site/engine/customize.js` 登记三套六色预设，顺序为 fur、shade、cream、dark、pink、nose。第三套随调色师成就开放。默认外观直接使用基准值。
4. 在 `site/engine/motion.js` 实现同名的 `signatures`、`reactions`、`greetings`，再调待机、走跑、发声和团身。动作首尾平滑回到基准。使用 `burst` 时在 `site/engine/paint.js` 增加对应符号。
5. 在注册表填写 `stickerMoment`、`peak`、`warmPeak` 三个归一化时刻及弧度制的 `stickerYaw`。`site/stickers.js` 负责对齐离散帧。不要另建按动物序号索引的数组。

## 3. 提交人工验收

- 逐只检查网页和桌面名称、排序、缩略图、热键、托盘切换、重新启动后的选择与原有九只默认表现。
- 逐帧查看八方向的行走、连续前滚翻、趴睡、三段表演、耳尖和脚掌轨迹，检查头身比例上下限、三槽叠穿和节日手动摘除。
- 检查透明 PNG、WebP 全循环、贴纸取帧和表情符号边缘，留意大头、长耳与帽子。测量最复杂姿态的控制体总量和帧耗时。
- 在隔离的 Windows 环境确认仅实时伙伴不会请求缺失的静态文件，并演练 Guard 退出、锁屏恢复和多屏 DPI 切换。新增共享文件须同步网页、桌面占位符、宿主内联和发行清单。
