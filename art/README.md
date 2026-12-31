# PawCoup 角色工作室

## 打开模型

| Blender 文件 | 造型 | 预览 |
| --- | --- | --- |
| [PawCoup.blend](PawCoup.blend) | 九只伙伴的招牌动作，含竹子和瓜子 | [图片](PawCoup.png) · [视频](../media/workshop.mp4) |
| [Expressions.blend](Expressions.blend) | 小剧场，含举手机的小鸭子、遮眼的兔子 | [图片](Expressions.png) · [视频](../media/workshop-acts.mp4) |
| [Affection.blend](Affection.blend) | 撒娇，含河狸的心、兔子心形耳、仓鼠递出的瓜子 | [图片](Affection.png) · [视频](../media/workshop-love.mp4) |

用 Blender 5.2.5 打开任一工程，按空格播放。每个工程有九个可编辑骨架。时间轴 1 至 48 帧，24 fps，第 49 帧是闭环检查用的首帧副本。每个文件保留表演中最有辨识度的姿势，并在其上制作两秒的呼吸、摆头、摇尾和手脚动作。姿态模式可以修改关节关键帧。若看不到骨架，开启视口叠加并选择相应的 Armature。

角色完整起势、收势、道具进出和指针手势在 [motion.js](../site/engine/motion.js) 实时求解。白边、阴影、汗滴、惊叹号、飘动的心等由 [paint.js](../site/engine/paint.js) 合成。Blender 的工作台预览展示实体和骨架，贴纸与网页展示合成结果。

## 怎样改一只角色

1. 在 [rig.js](../site/engine/rig.js) 查角色名、表情名和精选帧时间。常态眼睛的大小、眼距、反光和眼斑在 [sculpt.js](../site/engine/sculpt.js) 分角色定义。眼皮、眼神和表情标记受动作通道驱动。
2. [structure.js](../site/engine/structure.js) 解算骨架、耳根和耳尖、手腕、脚掌、尾巴及道具的接触点。小熊猫举手要同时调肩胛与肘部，避免直接拉长手臂。鸟类的 Wing、Carpal、Feather 与 Thigh、Shin、Foot 分开控制。
3. [sculpt.js](../site/engine/sculpt.js) 沿曲线生成连续截面。前后肢并入躯干，兔耳与内耳颜色沿同一条曲线弯曲。身体、头与耳、尾巴、表情细节、独立道具可以分层编辑。检查时同时看正面、斜侧、背面和白边关闭后的剪影。
4. [motion.js](../site/engine/motion.js) 的 signatures、reactions、greetings 分别定义招牌动作、小剧场和撒娇。新动作先设计蓄力、爆发、停顿和回落，再调整耳尖、翅尖、尾部和面部的跟随节奏。查看 [动作图鉴](../shortcuts/Sprite%20sheet.html)，拖动帧条或用方向键检查临界帧。
5. [skin.ts](studio/skin.ts) 是网页与桌面共享的光栅化代码。修改后在仓库根目录运行 `npm run build:skin`，生成 `site/engine/pixels.js`。该文件内嵌 WebAssembly，离线打开时无需拉取外部模块。

## 调整行走和前滚翻

这三份模型展示招牌动作、小剧场和撒娇。行走、转向、连滚的速度和朝向取决于鼠标输入，在 [动作图鉴](../site/index.html?pet=panda&clip=roll&dir=2&speed=0.5#sheet) 里可以检查任意一帧。先切侧面检查脊背弧度，再切背面检查尾根与支撑腿。

- [motion.js](../site/engine/motion.js) 的 `angleAt` 定义起势、匀速和收势。`rollTrack` 在抱团阶段接圈，展开后又来一次输入则落地再翻。眼睛、嘴和耳朵使用同一段动作进度。
- [structure.js](../site/engine/structure.js) 先绕角色自己的左右轴旋转，再朝向运动方向。用 `radius` 调整各物种抱团半径，用 `swing`、`tilt`、`swivel` 控制骨盆与肩膀的反向动作。`settleTail` 保持摆尾时的尾长。
- [sculpt.js](../site/engine/sculpt.js) 的 `rumpProfile` 定义臀部外轮廓。大熊猫的肩带沿前胸弯曲，后腿毛色跟随髋膝。调整色块时要同时看腿收拢和伸展的两个极限姿势。
- [paint.js](../site/engine/paint.js) 从旋转后的截面和椭球找接触点，保持起跳高度并把投影上的阴影留在地面。实时渲染与 64 像素导出共用该算法。

用 `npm run motion` 重新绘制[动作演示](../media/locomotion.mp4)。`npm test` 检查单次、连续、反向输入和接近落地时的下一次滚轮信号，`npm run test:full` 补测整段动作切换与多方向轮廓。

## 把比例和颜色改回实时端

在 Blender 中另存工作副本，展开默认隐藏的 Measurements 集合，再显示目标物种的子集合。修改 head、body、paw 线框的尺寸，移动 ear 相对头部的位置。limb、step 通过空物体的 values 属性调整。调色板使用物种名和颜色名对应的材质显示颜色。测量层使用模型单位，程序中的 X 向右、Y 向上、Z 朝向鼻尖。

导出会读取九组尺寸和颜色。下例先生成独立文件，核对后再用于更新 `site/engine/forms.js`。任意网格雕刻和手调关键帧只保留在 Blender 工程里，无法由测量脚本直接导回实时动作。

```powershell
blender -b .\art\PawCoup.blend --python-exit-code 10 -P .\art\studio\export_guides.py -- .\forms-preview.js
```

## 从实时端重建模型

下列命令从项目根目录运行，使用 Blender 自带的 Python 和 NumPy 以及系统的 Node.js。首次重建可换用新的输出文件名，以便保留手工雕刻和关键帧。脚本会写入同名 PNG 预览。

```powershell
blender -b --factory-startup --python-exit-code 10 -P art/studio/make_blend.py -- art/PawCoup.blend
blender -b --factory-startup --python-exit-code 10 -P art/studio/make_blend.py -- art/Expressions.blend --reactions
blender -b --factory-startup --python-exit-code 10 -P art/studio/make_blend.py -- art/Affection.blend --affection
foreach ($name in 'PawCoup','Expressions','Affection') {
  blender -b "art/$name.blend" --python-exit-code 10 -P art/studio/verify.py
}
```

[capture.cjs](studio/capture.cjs) 从实时端提取骨架和曲面控制量。[surface.py](studio/surface.py) 合并曲面、插值颜色并平滑权重。[make_blend.py](studio/make_blend.py) 建立骨架、网格和动画。[verify.py](studio/verify.py) 重新读盘检查权重、边界、主体连通性、道具绑定以及动画变形。重建后重新生成网页预览、指针和贴纸的命令见[项目说明](../README.md)。
