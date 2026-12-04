# CLAUDE.md —— 新会话接手必读

## 项目目标

用 Three.js 做一个**写实风格**的 3D 场景，复刻用户七八岁时（约 1990 年代）河北邢台任县农村老家的院子。
可以俯视、环绕旋转查看，也能以小孩视角（1.2 m）第一人称"走进去"。这是长期迭代项目，以后会继续加细节（如北屋室内）。

- **场景的权威描述是 [`docs/scene-spec.md`](docs/scene-spec.md)**。用户补充或修改细节时：先改 spec → 再改 `src/layout.js` / 代码 → `npm run plan` 重新生成平面图。
- 平面图：[`docs/plan.svg`](docs/plan.svg)（由 `scripts/gen-plan.mjs` 从 `src/layout.js` 生成，不要手改）。
- 风格红线：写实、温暖怀旧；不要卡通/低多边形；不要现代元素（空调外机、铝合金门窗、瓷砖外墙）。

## 坐标约定（全项目统一）

| 项 | 约定 |
|---|---|
| 单位 | 1 单位 = 1 米 |
| X | **+X = 东** |
| Z | **-Z = 北**，+Z = 南 |
| Y | +Y = 上，院子地面 y = 0 |
| 原点 | 整个宅院（院墙围合范围）的中心；宅院范围 X ∈ [-7.5, 7.5]，Z ∈ [-9, 9]（东西 15 m × 南北 18 m） |
| 矩形 | `src/layout.js` 中统一用 `{ x0, x1, z0, z1 }`（z0 在北，z1 在南） |
| 室内原点 | 每个房间室内地坪的西北角（墙内侧），见 `src/interiors/README.md` |

**所有尺寸/位置只写在 `src/layout.js` 里**，各模块从那里读，不要在模块里写死坐标。

## 技术栈与命令

- Vite 8 + Three.js 0.187（`three/addons/...` 引入扩展）
- `npm run dev` 本地开发
- `npm run build` → `dist/`（base = `/laojia-yuanzi/`，用于 GitHub Pages）
- `npm run build:single` → `dist-single/index.html`（vite-plugin-singlefile，所有资源内联，可双击打开）
- `npm run plan` → 重新生成 `docs/plan.svg`
- `npm run build && npm run shots` → Playwright 无头浏览器截图到 `screenshots/`（已 gitignore），并检查黑屏和页面报错；`npm run shots -- father-dog father-face` 只截指定机位。机位列表在 `scripts/screenshot.mjs` 的 `SHOTS`（俯视、环绕、门口、北屋两间室内、厨房室内、院内看大门、台阶看院子）。Playwright 用本机全局安装的版本，不在 package.json 里
- 页面支持 `?lamp=on`（里屋的灯一开始就开着）、`?tv=on`（外屋电视开着）、`?autoperf=off`（自检脚本都带上，否则无头浏览器 2 fps 会触发自动降档）、`?music=off`（不放音乐、不出“进入院子”遮罩，自检脚本都带上），`?view=top|orbit|walk` 直接打开指定视角，`&time=dawn|noon|dusk|night` 指定时间，`&quality=low|high` 指定画质，`&cam=x,y,z,tx,ty,tz` 指定相机位置/注视点；`window.__app` 暴露 engine / views 方便调试；`?film=dusk|night|all` 电影模式（见下）
- `npm run build && npm run film` → 电影模式离线逐帧渲染（scripts/film.mjs）：按 `layout.FILM` 的镜头一帧一帧渲染到 `film/frames-<镜头>/`，ffmpeg 合成 `film/<镜头>.mp4`，全部镜头再接成 `film/laojia-film.mp4` 配 BGM（`film/` 已 gitignore）；`npm run film -- dusk` 只渲染一个镜头，`npm run film -- --still dusk 1,5,9` 只拍静帧调机位。无 GPU 的测试机上 1920×804 每帧约 5 s；`FILM_SS=2` 超采样（慢 4 倍）
- 部署：`.github/workflows/deploy.yml`，push 到 `main` 自动构建并发布到 GitHub Pages
  （线上地址：https://songyutao0408-dot.github.io/laojia-yuanzi/ ）；同时把单文件版放到网站 `/laojia-yuanzi.html`，并更新名为 `latest` 的 Release（附件 laojia-yuanzi.html）

## 目录结构与模块职责

```
index.html              页面 + HUD（视角按钮）
vite.config.js          base 路径 / 单文件打包模式
src/
  main.js               入口：创建 engine，按模块组装场景，绑定 UI
  layout.js             ★ 唯一的尺寸/位置数据源（纯数据，不 import three）
  core/engine.js        渲染器、场景、相机、主循环（onUpdate 每帧回调、onResize、setRenderFn 接后期、renderNow）
  core/quality.js       设备性能分级 high/low（?quality= 可强制）；Q 为当前设置（texScale 贴图分辨率、leaf 叶片数量系数、GTAO、阴影、像素比）
  core/perfMonitor.js   运行中按实际帧率自动降档（< 28 fps：关 GTAO → 降像素比 → 降阴影 → 再降像素比）；?autoperf=off 关闭
  core/geom.js          矩形小工具
  core/box.js           box() 盒子工具 + worldUV()：按世界坐标（米）生成 UV，贴图比例真实、跨墙段连续
  core/whitebox.js      白模纯色材质（第 4 步后已基本不用，保留给快速试验）
  textures/             canvas 程序生成的 PBR 贴图（颜色/法线/粗糙度），见 textures/index.js 的清单
    leaves.js           带透明通道的叶片簇贴图（泡桐/石榴/枣/丝瓜/豆角）+ leafMaterial()
    prewarm.js          加载时逐张预生成所有贴图（每张让出一帧，驱动进度条）
    materials.js        mat(key) 材质库（首次使用时生成并缓存）；stainMat/wetMat/grassMat/coupletMat/fuMat 贴花材质
  ground/               黄土地面（院内没有砖路）、院外地面、井边湿地；horizon.js 院外远处的树林剪影（被雾吞没）
  buildings/            北屋、厨房、土墙、大门、影背墙、茅厕、猪圈（一个建筑一个文件；pigpen.js 第 18 轮，尺寸在 layout.PIGPEN）
    peel.js             墙皮剥落贴图（第 16 轮厨房）：blobPath 参差不齐的边、remnantPlasterTex 外墙砖上残留的泥灰皮 + 檐下熏黑（整面透明贴花）、peeledTex 内墙洋灰掉皮露砖
    wall.js             通用构件：wallWithOpenings（带门窗洞的厚墙，可带过梁/窗台/玻璃）、brickBox（四墙+地坪+平顶+檐口）、baseStain（墙根泛碱泥点）
    steps.js            北屋门前连通两间的石灰台阶（NH.steps.x0..x1）、天地神位小神龛（NH.shrine）
    doorsWindows.js     woodDoor（门框+门槛+向内半开的门扇+倒福；style 'plank' = 西北屋的老式木板门：本色竖木板、横穿带、木门闩）、woodWindow（木框窗棂）、couplets（春联+横批）
  trees/                泡桐（当地叫梧桐）、石榴、枣树（一种树一个文件）；picking.js 摘果子动画；swing.js 秋千（jujube.js 的 addSwingLimb 加出那根弯出来的枝干，参数在 layout.SWING；seat 座板上面的挂点、angle、keepAmp 一直荡着）
    treeBuilder.js      递归生长枝干骨架 → 缩放到目标树高/冠幅 → 树皮圆管 + 叶片卡片（InstancedMesh）+ 挂果点 + 碰撞体
    wind.js             叶片风摆（onBeforeCompile 注入顶点位移），main.js 每帧 updateWind(t)
  well/                 压水井：井台、铸铁泵身、出水嘴、压杆、铁桶、葫芦瓢；pumping.js 压水动画（压杆上下、水柱、桶里水位上升、涟漪）
  garden/               菜地：两畦（丝瓜、豆角）、起垄、竹竿人字架、藤叶卡片、丝瓜和豆荚；artichoke.js 影背墙和茅厕之间的洋姜
  lighting/             光照与时间
    index.js            Sky 天空（带云）+ 天空生成的环境光（PMREM，压低太阳光晕）+ 太阳/月亮平行光（阴影）+ 半球光 + 远雾；setTime(v)、onTimeChange
    timeOfDay.js        四个时间预设（清晨/正午/傍晚/夜晚）及插值；改光照手感主要改这里
    stars.js            星空 + 月亮
    nightLights.js      夜间：屋里吊灯泡（点光源）、窗后暖光面、门窗向外的聚光
    postfx.js           EffectComposer：RenderPass → 识别透明叶片的 GTAO（仅高画质）→ OutputPass（ACES + sRGB）
  effects/smoke.js      厨房烟囱炊烟粒子（setAmount 随时间变化）
  yard/                 院子里的零碎物件（一个物件一个文件，位置在 layout.YARD_ITEMS）：waterVat.js 大水缸、stoneSlabs.js 老青石板、impatiens.js 东北屋门口台阶东边的一丛指甲桃（凤仙花，第 19 轮替换了原来东梧桐下的水仙）、tricycle.js 时风三马车（车厢两边白字“时”“风”；第 18 轮挪到当院、车头朝东）、bicycle.js 二八自行车（第 17 轮）
  characters/           人和动物（父亲和大黄在西边梧桐树下，母亲在父亲和压水井中间洗衣服，小女孩在厨房灶前，两个男孩在枣树下荡秋千；位置在 layout.CHARACTERS；猪、鸡在 layout.PIGPEN / CHICKENS）
    person.js           通用的程序化人物（第 17 轮）：按身高出比例（child 头大腿短），衣服 top/bottom（shorts/pants、袖子 short/rolled）、头发 short/bob、手画脸（球面 UV）；pose(P) 每帧摆姿势（胯、上身前倾、两脚踝、两手腕，两段骨骼 IK）；clothTex 小格子/海魂衫条纹/碎花
    pigs.js             猪圈里的两头黑猪（第 18 轮）：eat 在石槽跟前拱食、lie 在棚子底下趴着喘气扇耳朵
    chickens.js         东墙头上的五彩大公鸡（隔 14 秒打一次鸣）+ 十只小鸡（在 home 点附近溜达、停下啄食，位置按真实时间算出来，不累加）；位置在 layout.CHICKENS（第 18 轮）
    mother.js           母亲（第 17 轮）：齐耳短发，坐小板凳洗衣服：大铝盆、洗衣水、搓衣板、泡着的衣服，两手在搓衣板上搓（按真实时间）
    boys.js             两个男孩（第 17 轮）：6 岁的挂在 swing.seat 上跟着秋千摆、腿前后甩；8 岁的站在后面，秋千荡回来时手伸到他背上推；swing.keepAmp 让秋千一直小幅度荡着。要等秋千建好，所以在 main.js 里创建
    girl.js             厨房灶前坐在小板凳上烧火的小女孩（第 16 轮）：十岁左右、马尾辫（一串 Limb 段，每帧按重力摆）、齐刘海、碎花裙子（floralTex）；faceTex/hairTex 是球面 UV（正脸 u = 0.25）；右手两段骨骼 IK 握柴、每 5 秒往灶膛里捅一下；位置在 layout.CHARACTERS.girl（和 KITCHEN.stool 一致），碰撞体连板凳一起
    father.js           父亲：参考照片衣着的程序化 3D 人物，**不贴照片**。头：椭球改出宽脸/下巴 + 鼻梁、眉骨、眼窝等起伏；faceAtlas() 用 canvas 画脸（左半边正面投影：黑短发往后梳、浓眉、细长眼、法令纹）和后脑勺（右半边），按三角形分正面/背面给 UV；hairlineY()/backHairlineY() 同时决定画的发际线和头发鼓起的位置。衣着：衬衫、格子毛背心（V 领用 alphaMap 挖）、运动裤、运动鞋；左手插兜，右手两段骨骼 IK 搭在狗头上。之前的照片版本在 git 历史 PR 13 里
    dog.js              大黄：坐姿中华田园犬，尾巴摇、眨眼、呼吸；nuzzle() 往父亲腿上蹭（约 3 s）
    rig.js              Limb（两点间肢体）、solveTwoBone（解析两段骨骼 IK，父亲右臂用）、ellipsoid
  audio/                背景音乐
    bgm.mp3             用户提供的 BGM（2:40）：已裁掉开头 0.13 s 空白、开头 0.3 s 淡入、结尾 3 s 淡出，128 kbps（原曲结尾是突然停住的，不淡出循环会“咔”一下）
    bgm.js              createBGMPlayer()：<audio loop> 边下边播 + Web Audio GainNode 淡入淡出（iOS 的 audio.volume 只读）；空闲时预取成 blob；后台暂停；probe() 自检用
                        单文件版里 MP3 以 data: 内联；只通过 SRC.url 引用一次，否则压缩器会把 3.4 MB 的字符串复制多份
  controls/             浏览与交互
    viewModes.js        三种模式切换：top 俯视（平移缩放）、orbit 环绕、walk 走进去
    firstPerson.js      第一人称：WASD/方向键、Shift 跑、按住鼠标拖动转头（不锁定鼠标）、上台阶、进门辅助（朝门走时自动往门洞中线靠）、视线起伏；视野 68°，滚轮 / 双指捏合（touch.js）在 35°~105° 之间拉宽看全景（第 17 轮），离开走进去时恢复 50°
    colliders.js        从 userData.solid 的 Mesh 生成可旋转矩形碰撞体 + 高度过滤；groundHeight(x,z) 台阶/室内地坪
    touch.js            手机：左下虚拟摇杆、滑动转头、轻点交互
    interact.js         走近时出现大按钮（压水/摘石榴/打枣/荡秋千/摸摸大黄/里屋拉灯/外屋开电视/厨房拉风箱），按 E 执行第一个；直接点画面会选点击处 90 像素内够得着的目标；“兜里”计数
  interiors/            室内细节，见 interiors/README.md；挂在 interior-anchor-* 上，尺寸在 layout.WEST_ROOM 等（室内坐标）
    common.js           室内共用：canvasTex、rng、seamlessBlob、炕席、被面、枕头、一摞被子 quiltStack、木纹 woodTex、挂历做旧 calendarTex、旧大白 plasterTex、水泥墙裙 cementTex、旧砖地 floorTex
    northWestOuter.js   西北屋外屋陈设（尺寸在 WEST_ROOM.outer）：大木头炕（枕头朝外、靠墙摞被）+ 白纱蚊帐（第 17 轮，outer.net）、翘头长条几 + 柜桌 + 两把椅子（第 17 轮按用户的图，outer.desk；条几右边暖水壶、茶具）、柜桌上的黑白电视（tv.toggle() 开关：亮线 → 雪花 → 黑白测试图，屏幕前一盏小点光源）+ 座钟（按用户照片：横放木壳、拱顶、镶条立柱，指针走现在的时间）、斑驳圆桌、洗脸盆架 + 洋瓷脸盆（红口沿、囍字，按用户照片）+ 毛巾、脚踏缝纫机
    northEast.js        东北屋（东西 6 m，仓库；尺寸在 layout.EAST_ROOM）：旧大白 + 水泥墙裙、旧砖地；西墙到北墙一溜石灰大缸（玉米/麦子/绿豆/芝麻/油菜籽/棉花/木盖/麻袋，每口朝屋里贴一条红纸写装的什么 labelTex，第 17 轮）、南窗下的床、墙角蛛网（透明贴图）、墙上爬的壁虎（贴图片，趴一会儿窜一下）
    kitchen.js          厨房室内（第 14 轮，按用户照片；风箱尺寸在 layout.KITCHEN.bellows，世界坐标）：黄泥内墙 + 灶上方熏黑、泥灰灶台 + 带耳大铁锅、灶膛（炭火、火苗、三根柴、橙色点光源，火力 = 0.35 + 推风箱攒的劲）、旧土黄色木风箱；第 16 轮内墙改成洋灰（墙裙 K.inside.dado 以下深灰 cementTex、以上浅灰 cementUpperTex）+ 掉皮露砖（K.inside.peel）；pump() 拉一下（按真实时间走：前 42% 往外拉火变小，后面往里推火变旺）；kitchenThings()（第 15 轮按照片添的杂物：木架子、洋瓷盆、暖水壶、缸子、小坛子、铝锅、面粉袋、玉米筐、蜂窝煤、大釉缸、筛子笊篱、辣椒串、小凳；位置在 layout.KITCHEN.shelf 等）
    innerCabinets.js    西北屋里屋东墙（正对门洞）的豆绿漆大衣柜（梅花喜鹊）+ 碗柜（推拉玻璃、碗盘茶杯、圆闹钟），第 17 轮按用户的图；尺寸在 WEST_ROOM.cabinets
    northWest.js        西北屋（东西 9 m）：隔墙分外屋（6 m）/里屋（3 m），门洞白布门帘（顶点动画，人走近被撩开）；墙面旧大白 + 墙根 0.55 m 水泥墙裙（finish() 给每面墙贴两层，外屋也用）、磨旧淡红砖地面；里屋的炕（东西两头顶墙，炕席、炕沿；中间试过竹床、木头床，用户都否了）、被子、拉线开关 + 15 瓦灯泡（lamp.pull() 开关，高画质点光源带阴影）、隔墙上三张挂历（用户给的明星挂历照片，第 20 轮换成新的三张 calendars/cal-1..3.webp，宽高比 0.69；calendarTex() 做旧，夹条 + 挂绳 + 钉子）、西南角水缸（复用 yard/waterVat.js）、两台做蜡烛的器具（按用户照片）+ 煤球炉、熏黑的南墙（窗洞处挖空）和顶棚
  cinema/               电影模式（第 21 轮）：film.js 接管相机按 layout.FILM 的关键帧走（CatmullRom、两头缓入缓出、镜头之间淡入淡出），隐藏界面，阴影贴图加大到 4096；&ft=秒 停在某一刻；&render=1 把 performance.now 换成虚拟时钟、停掉自动循环，脚本调 __film.frame(i) 逐帧走（所有按真实时间的动画都严格等间隔）。grade.js 调色（S 曲线、暗部偏暖/偏蓝、暗角、颗粒、宽银幕黑边、fade）。后期链在 lighting/postfx.js 的 film 选项：4×MSAA → 压低过亮像素（太阳圆盘几千的亮度会让泛光糊成一片）→ UnrealBloom 泛光 → OutputPass → 调色
  ui/                   样式；timeSlider.js 时间滑块；hud.js 提示/操作说明/兜里计数/准星；compass.js 指北针；musicButton.js 音乐开关（指北针左边，偏好存在 localStorage 'laojia-bgm-v2'）
scripts/
  film.mjs              电影模式离线逐帧渲染 + ffmpeg 合成（第 21 轮）
  gen-plan.mjs          由 layout.js 生成 docs/plan.svg
  screenshot.mjs        自检截图
  interaction-test.mjs  交互自检（npm run test:interact，ONLY=A..L 可只跑部分）：只用真实按键/点击/触摸，从附近自己走过去：斜着进西北屋、进厨房、井边按 E、点按钮摘石榴、点画面摘石榴、打枣、手机摇杆进东北屋、手机点压水、摸大黄（H）、穿过门帘进里屋拉灯（I）、外屋走到电视跟前开电视/点屏幕关（J）、厨房按 E 拉风箱火变旺/低头点把手（K）、外屋里滚轮拉宽视野再拉回、切回环绕恢复（L）
docs/
  scene-spec.md         场景权威描述
  plan.svg              俯视平面图
  老家院子-完整prompt.md / .pdf   完工后整理的完整 prompt（从头复刻用；以后场景再改，记得同步更新这两份）
```

## 实现约定

- **碰撞**：参与第一人称碰撞的 Mesh 设 `userData.solid = true`（墙、树干、泵身、玻璃、门扇等；地坪、台阶、屋顶为 false）。controls/colliders.js 在第一次进入“走进去”时收集，只认绕竖轴的旋转；高度在“脚底+0.22 m ~ 脚底+1.3 m”之外的不挡人。新加的室内家具要挡人就设 solid=true；以后室内地坪有变化要同步改 groundHeight()
- **室内锚点**：北屋每间、厨房各有一个 `interior-anchor-<west|east|kitchen>` 节点，位于室内西北角墙内侧、地坪面，`userData.size = { w, d, h }` 为室内净空
- 北屋室内地坪 0.45 m，门洞底 = 地坪；门外是连通两间的 3 级台阶（x0..x1），groundHeight 按整条台阶算；青石板也能踩上去（groundHeight 里按旋转矩形判断）
- 树冠不能用球体：用 treeBuilder 的枝干骨架 + 叶片卡片。树的外形参数在各物种文件顶部的 PARAMS 里
- **交互要宽容**：不要求精确点中小物件（石榴 8 cm、压杆 3 cm）；用户实测过“必须点准”在手机上基本用不了。新增可交互物件时也走“走近出按钮 + 点击就近吸附”的路子
- **父亲不要贴照片**：用户先后否定了程序捏的人物（不像）、抠图照片人（和环境格格不入）、照片的脸贴到 3D 头上（“太丑了”）。最后明确要求：按照片做 3D 的就行，像不像无所谓，**不要再把照片上的脸贴上去**。照片只作衣着、发型、身形的参考，仓库里不放父亲的照片
- **测试要模拟真人**：交互测试只用真实输入事件（keyboard.down / mouse.click / 触摸），不要直接调控制器或瞬移到目标上——第 6 步第一版就是因为测试“作弊”而没发现问题
- **可采摘的果子**：石榴每个果子是一个 Group（userData.fruit = 'pomegranate'，split 表示咧口）；枣子是一个 InstancedMesh（userData.fruit = 'jujube'），摘掉时把对应实例矩阵缩为 0
- 自检截图要等加载层消失（`#loading.done`）再拍——第 7 步加了进度条后，`__sceneReady` 会在贴图生成完之前就变成 true
- 自检截图：无头浏览器软件渲染很慢，每个机位 30~60 s，偶尔导航超时，脚本会自动重试一次；截图前等 4 s 让阴影和环境光就绪（太早截会看起来没有阳光）
- **光照经验**：傍晚/清晨太阳太低（< 10°）时，2.2 m 的西土墙和 10 m 的泡桐会把整个院子罩进阴影，所以光照用的太阳比天空里的太阳略高；天空生成环境光时要压低太阳附近的米氏散射，否则朝着太阳的墙会被“照白”
- 透明/贴花/烟/远景用 `userData.noAO = true` 或透明材质，GTAO 渲染法线时会跳过它们
- **贴图与 UV**：盒子类几何用 `core/box.js` 的世界坐标 UV（单位：米），贴图 `textureSet(..., meters)` 设置 repeat = 1/meters。不平铺的画面（瓷砖画、春联）用几何体自带 0..1 UV
- **贴图都是运行时 canvas 生成**，首次打开有生成耗时（`window.__app.buildMs`，测试机上高画质约 4 s、低画质约 1.3 s）；分辨率总开关 `TEX.scale`（低画质 0.5）。fillMulti 回调里的 x, y 始终是设计分辨率坐标，新写贴图照常按设计尺寸写即可；新材质加进 materials.js 的 DEFS 会被自动预生成
- 室内墙面：西北屋、东北屋都是旧大白 + 墙根 0.55 m 水泥墙裙；厨房是洋灰墙（第 16 轮更正：不是黄泥）：墙根 1 m 深灰墙裙 + 上面浅灰，几处掉皮露砖
- 厨房是**砖房**（第 16 轮用户和家人确认，不是土坯房）：外墙旧砖 + 残留的泥灰皮
- 动画要按真实时间走（performance.now 算 dt），不要按帧累加：无头浏览器只有 2 fps，dt 又被截到 0.1 s，按帧走会慢好几倍，测试就会读到半截状态（电视开机、风箱都踩过这个坑）

## 工作流程（用户要求）

分步进行；**每完成一步：更新本文件 → 截图自检 → 提交、推送、开 PR（写清做了什么、重点看哪里）→ 停下等用户确认**。
开发分支：`claude/wizardly-shannon-atq3e3`。

## 进度

- [x] **第 1 步**：项目骨架、CLAUDE.md、docs/scene-spec.md、GitHub Pages 部署、俯视平面图 `docs/plan.svg`（v4：按父亲确认的 15 m × 18 m 重新布局，门窗/茅厕已核对）
- [x] **第 2 步**：纯色方块白模（北屋、厨房含真实室内空间和门洞；各树的比例、间距）
- [x] **第 3 步**：材质与建筑细节（红砖、土墙、门窗、台阶、灶台、影背墙瓷砖画、铁门）
- [x] **第 4 步**：植物（梧桐、石榴、枣树、菜地）和压水井
- [x] **第 5 步**：光影、Sky 天空、GTAO/SSAO、时间切换、星空、炊烟、雾
- [x] **第 6 步**：三种浏览模式完善、第一人称碰撞、手机摇杆、压水井/摘果交互、指北针
- [x] **第 7 步**：性能分级、单文件 HTML 打包（Release 附件或 dist-single/）、README 写在线链接和操作说明

七步全部完成。之后追加：背景音乐（src/audio/，用户第一次点击/按键后开始循环，♪按钮开关并记住选择）。最初是代码合成的原创小曲，后按用户要求换成用户提供的 MP3（合成版在 git 历史 PR 9 里）。音乐默认开：加载完先直接试播，被浏览器自动播放策略拦下就显示“进入院子 ♪”遮罩（#enter），点一下开始。注意：无头 Chromium 不拦自动播放，而且 navigator.userActivation 一开始就是 true，测拦截路径要自己在 init script 里按 isTrusted 的输入事件模拟。

之后的迭代（各屋室内）：先改 docs/scene-spec.md，室内放 src/interiors/，挂到 interior-anchor-* 上；每次改完照旧截图自检、开 PR。

第 21 轮（试做）：电影模式（src/cinema/、scripts/film.mjs、layout.FILM）。对比 Golden Line 那个片子后，用户让先挑一两个镜头试试：① 傍晚“斜阳”：东梧桐树下朝西对着落日横移，逆光、金色雾气，母亲洗衣服在前景、父亲和大黄在中景、厨房门里透出灶火；② 夜里“灯”：人都进屋了，从院子南边慢慢推向北屋，里屋拉线灯和外屋电视开着、门窗透出暖光、月亮和星星。调镜头的经验：高处俯拍会露出院墙外又平又空的地面和剪纸似的远景，不好看；镜头别贴着三马车、厨房墙等大块东西；人物离镜头四米以上、最好逆光或夜里；太阳要先压亮度再进泛光。

第 20 轮：西北屋里屋隔墙上的三张挂历换成用户新给的三张（src/interiors/calendars/cal-1..3.webp；用户要求把前两张底下的“公众号·追忆光影梦”水印抹掉了，用同一行旁边干净的纸面/蓝底盖住）；同步改完整 prompt（md + pdf）。

第 19 轮：东梧桐下的水仙换成指甲桃（凤仙花，yard/impatiens.js），种在东北屋门口台阶东边、窗户底下往西一点；同步改 docs/老家院子-完整prompt.md / .pdf。

第 18 轮：三马车挪到当院（车头朝东）；菜地南头让出来做猪圈（buildings/pigpen.js）+ 两头黑猪（characters/pigs.js）；东墙头五彩大公鸡 + 十只小鸡（characters/chickens.js）。

第 17 轮（二）：东梧桐下一盆水仙、里屋东墙衣柜 + 碗柜、东北屋粮缸贴红纸、时风三马车、二八自行车（yard/，位置在 layout.YARD_ITEMS）；走进去以后滚轮 / 双指捏合拉宽视野看全景。

第 17 轮（一）：加母亲洗衣服（mother.js）、两个男孩荡秋千（boys.js），两人都用新的通用人物 person.js；外屋炕上加蚊帐；电视桌换成翘头长条几 + 柜桌 + 两把椅子。

第 16 轮（二）：厨房按用户和家人回忆改成砖房：外墙旧砖 + 残留泥灰皮（buildings/peel.js、layout.KITCHEN.outside.plaster）、水泥顶板，外面添坛子/大瓦缸/柴火垛/梯子/玉米筐；内墙洋灰 + 墙裙 + 掉皮露砖；灶前加烧火的小女孩（characters/girl.js）。

第 16 轮（一）：父亲和大黄一起往东挪 1.5 m（layout.CHARACTERS），不挡厨房门口；人在厨房里不出“摸摸大黄”（interact.js 判断 kitchenRoom.inKitchen）。

第 15 轮：厨房再按用户的外观/屋里照片改：buildings/kitchen.js 外墙改成开裂黄泥墙（mudOutsideTex，掉皮处露旧砖/土坯，位置在 layout.KITCHEN.outside.patches）、去掉女儿墙改泥屋檐、木板门 + 糊塑料布的 plain 木窗、墙上圆筛子/辣椒串/扫帚/玉米秸；屋里布局不动，风箱改土黄色，加 kitchenThings 杂物。

第 14 轮：厨房按用户照片重做：外墙旧砖（brickOld）、黄泥内墙、灶台 + 灶膛火、风箱（可拉）。

第 13 轮：西北屋里屋的海报换成用户给的三张 1993 年挂历照片。

第 12 轮：东北屋（仓库）：木板门、石灰大缸装粮食、南窗下的床、蛛网、壁虎。

第 11 轮：西北屋外屋陈设（木板门、电视桌/黑白电视/座钟、大木头炕、圆桌、洗脸盆架、缝纫机）。座钟后来按用户补发的照片改成横放的拱顶木壳座钟。

第 10 轮：西北屋室内第一部分（隔墙分外屋/里屋六四开、门帘、旧大白墙 + 水泥墙裙、旧砖地；里屋的炕/被子/拉线开关灯/海报/水缸/做蜡烛的器具/熏黑的南墙、南窗）。东北屋、厨房室内还没做。

## 待确认 / 已做的假设

见 `docs/scene-spec.md` 中所有 **【待确认】** 标记。

已确认：院子 15 m × 18 m（含北屋）；北屋西北屋东西 9 m、东北屋 6 m（v25 更正，原先平分 7.5 m），南北 5 m；厨房与西北屋间有约 2 m 空当；厨房门窗朝东、烟囱在西北角；南侧用土墙代替邻居房子；梧桐（v5 改为约 10 m）。

另已确认（v3）：西北屋窗只在门西侧（v20 更正：里屋南墙也有一扇窗，layout 里 inner: true）、东北屋窗只在门东侧；空当西端有土墙；影背墙距大门三四米；茅厕东西约 2 m。

另已确认（v4）：大门无红砖门垛；菜地种丝瓜、豆角。另已确认（v5）：梧桐约 10 m 高、冠幅半径约 5 m；北屋隔墙无门。另已确认（v7）：所有砖为很淡的旧红色；院内没有砖路（裸露黄土，不要加任何通道/砖/装饰）；梧桐即泡桐；北屋墙根 0.35 m 水泥勒脚。第 8 轮（家人补充的水缸、洋姜/青石板、连通台阶/天地神位、秋千）里样式和范围是 Claude 补的，在 spec 里标了【待确认】。
