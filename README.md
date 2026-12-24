# 市场营销 500 题 · 刷题、错题本与原理图解（v7 底层移动优先原生版）

全量内置 **500 道市场营销学试题**（260 道单选题 + 240 道判断题，划分为 7 大核心模块），**纯静态零构建依赖**，从底层三段式锁视口 App-Shell 与 Mobile-First CSS 完全重构，提供接近原生 iOS / Android 应用的离线刷题体验，并渐进增强至平板与桌面端。

## 项目结构

```text
marketing-quiz-v7/
├── .github/workflows/deploy.yml   # GitHub Actions 自动部署至 Pages
├── .nojekyll                      # 禁用 Jekyll 解析
├── sw.js                          # 离线优先 Service Worker（弱网/飞行模式照常刷题）
├── manifest.json                  # PWA 清单（配合 4 张超采样 PNG 图标）
├── icons/                         # apple-touch-icon + 192/512/maskable PNG 图标
├── data/questions.js              # 500 道全量结构化题库（window.QUESTION_BANK）
├── index.html                     # 三段式 App-Shell、沉浸式刷题顶栏/底栏与原生 Action Sheet
├── styles.css                     # 100% Mobile-First（320px 向上渐进增强）、零 CLS、能力门控 Hover
├── effects.js                     # SpringSheet 可打断物理弹簧抽屉、同轴 Toast、CSPRNG 防重复乱序
├── anatomy.js                     # 3 台支持手指直接横滑操控的等距 SVG 机械原理仪
├── app.js                         # 完整端到端状态机、持久化模考、错题本、数据校验与焦点陷阱
└── README.md                      # 部署与使用指南
```

## v7 底层移动端重构亮点

1. **三段式原生 Locked App-Shell（`height: var(--app-h, 100dvh)`）**：根视口锁死防穿透，顶栏与底栏处于稳定 Grid 轨道中，每个页面拥有独立原生动量滚动容器（切换页面不丢滚动位置；重复点击当前底部 Tab 平滑回顶）；弹出软键盘时自动按 `visualViewport.height` 收缩并隐藏底栏。
2. **沉浸式单手刷题工作台（消除双底栏堆叠）**：手机端进入刷题/模考时，顶栏自动切为「`← 返回` + 模式/计时 + 背题/换序/设置 + 贴底细进度条」，底部由单一 `58px` 拇指操作 Dock（`上一题 / 答题卡 / 下一题·交卷`）独占，整屏立省 **+108px** 垂直阅读空间。
3. **真正可中途抓回的物理弹簧抽屉（`SpringSheet`）**：答题卡抽屉与偏好设置抽屉由 `SpringValue` 实时驱动 `translate3d` 与遮罩透明度；支持手柄区与列表滚到顶（`scrollTop <= 0`）下拉关闭，关闭途中随时可伸手抓回接管，速度无缝交接；确认框与本轮小结在手机端原生底部弹出，搜索弹窗贴顶防键盘遮挡。
4. **顶部安全区 Banner Toast**：手机端通知停靠在顶栏下方（永不挡住选项与底栏），支持**向上滑（与入场同轴）**与左右划走；桌面端自动落位右下角并支持向下滑关闭。
5. **可手指直拖的等距原理仪 + 真正离线 PWA**：`Fig 2`（盈亏平衡台）与 `Fig 3`（PLC 仿形仪）支持直接在图面上左右手指滑动调参，同时配备 `40px` 触控滑杆；内置 `sw.js` 离线缓存，添加到手机主屏幕后断网也可全量刷题、复盘与模考。

## 部署到 GitHub Pages

1. 解压 `marketing-quiz-github-pages-v7.zip`，将 `marketing-quiz-v7/` **内部全部文件**（含 `.nojekyll`、`sw.js`、`icons/` 与 `.github/`）推送或上传至 GitHub 仓库 `main` 分支根目录。
2. 进入仓库 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**（或 `Deploy from a branch` → `main` / `/(root)`）。
