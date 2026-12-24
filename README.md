# 星愿之夜 · 圣诞节互动贺卡

先收下一张被烟花围绕的圣诞贺卡；点贺卡外任意地方后，进入正在下雪的圣诞夜。在屏幕内滑动，就能从正面、右侧、背面、左侧 360° 环顾发光的圣诞树。

![贺卡预览](preview/greeting-desktop.jpg)

![圣诞树预览](preview/tree-desktop.jpg)

## 怎么打开

直接双击 [index.html](index.html) 即可。页面不需要安装、不需要联网，也没有第三方运行库或外链资源。建议使用新版 Edge、Chrome 或 Safari（需要浏览器支持 WebGL 2）。

## 怎么玩

| 操作 | 效果 |
| --- | --- |
| 点击贺卡外任意位置 / “开启圣诞夜”按钮 / `Esc` | 收起贺卡，看到圣诞树和雪夜场景 |
| 地址后加 `?name=小明`，例如 `index.html?name=小明` | 用链接临时指定收件人名字；默认显示“高咏琪”，贺卡上没有改名按钮或输入框 |
| 鼠标拖动 / 横向滑动 / 滚轮 / `←` `→` | 绕树旋转，查看四个方向和它们之间的任意角度 |
| 上下拖动 / `↑` `↓` / `Shift + 滚轮` | 改变观看高度，从平视看到俯瞰 |
| 轻点夜空 / 空格 / 右上角“烟花” | 在夜空放烟花；开场和收起贺卡时也会自动放 |
| 右上角“音乐” / `M` | 开启或关闭八音盒版《Jingle Bells》（默认关闭，由浏览器实时合成） |
| 右上角“贺卡” | 重新打开贺卡再看一遍 |

空闲约 5 秒后，圣诞树会以很慢的速度自己转动，方便安静欣赏；一碰屏幕就会停下。系统开启“减少动态效果”时，自动旋转和飘雪会相应放慢或停止。

## 页面里有什么

- 极简冬夜：深蓝星空、薄极光和持续飘落的三层雪；不摆放月亮、木屋、远山和贴片松林，让雪地和树成为主角。
- 一块和圣诞树连成一体的厚白雪地：6,880 个顶点、13,440 个三角形的雪地地形完全不透明，并随树一起转动；中央雪丘进一步加高加厚，层叠起伏呼应树冠的圆锥轮廓，外圈是树形裙摆状雪檐与自然风积的缓坡。
- 一棵绿色为主、白雪点缀的圣诞树：15,600 多个松针粒子铺出 36 层翠绿松枝，约 940 个带深度遮挡的雪团落在枝梢、树顶和部分彩球上，配以暖色螺旋灯串、60 颗彩球和树顶星。松针和彩球用真实透明度覆盖雪地背景，不再靠叠加白光把树洗白。
- 页面底部不再显示指南针与文字提示框，只保留拖动、滑动、滚轮和键盘操作本身；无障碍说明仍然保留在页面隐藏文本与这份说明里。
- 五种烟花：牡丹、菊花、双环、垂柳、频闪，有点击升空和自动施放两种方式；最后一颗粒子消散后会彻底清空烟花画布，天空不留虚影。
- 针织纹贺卡：奶油色纸张、烫金边框、冬青浆果徽章、松绿书法字与火漆印，文字随屏幕宽度等比缩放。
- 响应式布局：已在 1440×900、390×844、844×390 横屏、768×1024 和 320×568 下检查。
- 夜空、极光和星空由 Canvas 2D 绘制，雪地与圣诞树由原生 WebGL 2 绘制；没有图片素材或外部贴图。

其他屏幕尺寸的预览图在 `preview/`：桌面侧视与俯视、手机竖屏贺卡、树景和侧视。

## 文件结构

```text
index.html                 页面结构、贺卡 SVG 与可访问文本
styles.css                 场景、贺卡、响应式与动效样式
favicon.svg                星形站点图标
js/
  utils.js                 随机数、颜色和 Canvas 小工具
  backdrop.js              极简冬夜天空、星星与极光
  tree.js                  WebGL 2 圣诞树、枝头积雪、树形雪地与树顶星
  effects.js               三层飘雪、烟花粒子与烟花类型
  music.js                 Web Audio 八音盒编曲
  main.js                  贺卡状态、收件人名字、环顾交互与渲染循环
preview/                   由无头浏览器截取的预览图
tests/                     Playwright 验收和预览图生成脚本
scripts/
  build-pages.mjs          整理 Cloudflare Pages 发布目录 dist/
```

## 部署到 Cloudflare Pages

Cloudflare Pages 可以直接上传静态文件，不需要买云服务器，也不需要准备 Node 服务。本页面只有 9 个静态文件，不需要构建框架。

### 方式一：直接上传（最快）

1. 在项目里运行 `pnpm pack:pages`，会生成只包含网页成品的 `dist/` 目录。也可以使用已经打好的 `release/starlit-christmas-cloudflare-pages.zip`。
2. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)，进入 **Workers & Pages → Create application → Pages**，选择 **Direct Upload / Drag and drop your files**。
3. 填一个项目名（例如 `starlit-christmas`），把整个 `dist/` 文件夹或压缩包拖进去，点 **Deploy site**。
4. 部署完成后会得到一个 `https://<项目名>.pages.dev` 的 HTTPS 地址。以后更新页面时，进入项目点 **Create a new deployment** 再上传一次即可。

注意要上传 `dist/`，不要上传整个项目目录；里面的 `tests/`、`node_modules/` 等不是网页需要的文件。直接上传项目以后不能再改成 Git 自动部署，如果需要自动部署请用方式二。

### 方式二：连接 Git 自动部署

1. 把本仓库推送到 GitHub 或 GitLab。
2. 在 Cloudflare Pages 里选择 **Connect to Git**，选中这个仓库。
3. 构建设置填写：Framework preset 选 **None**，Build command 填 `node scripts/build-pages.mjs`，Build output directory 填 `dist`。
4. 保存并部署。以后每次推送到生产分支，Cloudflare 会自动重新构建发布。

### 自定义域名与额度

- 默认的 `*.pages.dev` 已经自带 HTTPS。绑定自己的域名：进入 Pages 项目 → **Custom domains** → 添加域名。域名如果托管在 Cloudflare，DNS 和 HTTPS 会自动配好；如果不在，按提示添加 CNAME。
- 免费版单次构建最长 20 分钟、每月 500 次构建、每个站点最多 20,000 个文件、单个文件最大 25 MiB；拖拽上传最多 1,000 个文件。本项目只有 9 个文件，压缩包约 40 KB，额度完全够用。
- 如果主要给中国大陆的朋友访问，`pages.dev` 的访问速度可能不稳定；建议绑定自己的域名测试实际访问效果，必要时改用国内静态托管或云服务器。
- 官方说明：[Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [Limits](https://developers.cloudflare.com/pages/platform/limits/)

## 本地验收

项目用 Node.js 20+ 和 `playwright-core`。在本机安装依赖后运行：

```powershell
pnpm install
pnpm test
```

验收脚本会通过 `launchPersistentContext` 启动无头 Edge，强制使用硬件 GPU（`--enable-gpu` / ANGLE），每个用例使用 `.cache/` 中的全新隔离 profile，并在结束时关闭并清理。若 Edge 不在默认位置，可设置环境变量 `EDGE_PATH` 指向 `msedge.exe`。

脚本覆盖：WebGL 硬件渲染确认、初始贺卡与文字、默认名字“高咏琪”三字完整显示、“换名字”按钮与表单彻底移除、旧本地名字不再覆盖默认值、点击卡片不关闭 / 点击外面关闭、旧底部提示框彻底移除、四个方向、滚轮、鼠标拖动、触摸滑动、改变观看高度、点击夜空和按钮放烟花、烟花结束后画布 0 残影像素、键盘操作、音乐开关、重看贺卡、自动环顾、帧率、手机布局与离线 `file://` 打开。

最近一次验收在 RTX 3060 Laptop GPU / Edge 159 无头环境中通过 18/18 项：桌面约 116 fps，手机竖屏（390×844、DPR 2）约 95 fps；全部请求均来自页面自身文件。

重新生成预览图：

```powershell
pnpm preview
```

## 已知边界

- 树景需要 WebGL 2。浏览器没有开启 3D 绘图时，页面会显示提示，但雪景、烟花、贺卡和音乐仍能正常使用。
- 贺卡、雪景和音乐都由代码在浏览器里实时生成；截图中的烟花位置来自预览时使用的固定随机种子，实际打开时每次烟花形状和位置会稍有不同。
- 页面默认显示“高咏琪”，没有改名按钮和输入框；需要临时换称呼时，在地址后加 `?name=...` 即可。旧版本曾保存在浏览器里的名字不会再覆盖这个默认名字。
