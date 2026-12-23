# 市场营销 500 题 · 刷题、错题本与原理图解（v6 全链路完善版）

全量内置 **500 道市场营销学试题**（260 道单选题 + 240 道判断题，划分为 7 大核心模块），**纯静态零构建依赖**，同时面向桌面端与移动端（iOS Safari / Android Chrome）提供完整的刷题、错题复盘、模拟考试与交互式原理图解体验。

## 项目结构

```text
marketing-quiz-v6/
├── .github/workflows/deploy.yml   # GitHub Actions 自动部署至 Pages
├── .nojekyll                      # 禁用 Jekyll 解析
├── icons/                         # 4× 超采样抗锯齿 PNG PWA 图标
├── data/questions.js              # 500 道全量结构化题库（window.QUESTION_BANK）
├── index.html                     # 6 视图语义结构、模考返回条、确认框与抽屉
├── styles.css                     # 暖纸浅色 / 曜石暗色、零 CLS、触控热区与 Anatomy 令牌
├── effects.js                     # CSPRNG 防重复乱序、可取消波纹、离屏暂停徽章/流光与可撤销通知
├── anatomy.js                     # 3 台等距 SVG 机械原理仪（静置演示、真实弹簧、键鼠可操作）
├── app.js                         # 完整状态机、模考持久化恢复、错题本、数据校验与焦点陷阱
├── manifest.json                  # PWA 清单
└── README.md                      # 部署与使用指南
```

## v6 核心完善项

- **逻辑漏洞修复**：答完揭晓的题目严格锁定禁止重复作答刷连对；切页时取消 `autoNextTimer`、`swapTimer` 与波纹过渡回调，防止后台跳题或抢切视图；模考交卷同步写回 `state.answers` 与错题 `correctStreak`；未作答交卷前弹出页内确认框并支持一键跳回首道未做题；模考状态持久化至 `localStorage`，切后台/刷新页面仍可继续或到时自动交卷；状态校验 `sanitizeState` 严格清洗导入 JSON 中的 `NaN`/负值/非法 ID；重置进度后递增代数锁防止旧 Toast“撤销”复活已清空数据。
- **错题本闭环**：支持高频筛选、高亮搜索、原地盲测（同步支持选项乱序）、“对 1 次 / 连对 2 次移出”双规则（`1/2` 掌握后可点击“再盲测一次”）、一键撤销、错题小测、40 条分页与 Markdown 导出。
- **Anatomy 等距原理图解升级**：3 台机械仪均接入 `IntersectionObserver` 离屏暂停、静置自动演示（交互即停，3.6s 恢复）、直接键盘 `role="slider"` / 方向键微调、`aria-live` 阶段播报；`Fig 1` 中间商交换塔平滑滑入并带方向虚线流；`Fig 2` 底座/保本标旗/产量滑车全联动（超量程诚实标注）；`Fig 3` 垂直探针接入真实 4 子步阻尼弹簧，阶段名与斜率严格取自同一动画瞬时。
- **动效、打断性、零 CLS 与移动端细节**：移除高频切页 `.view.active` 位移动画；`BorderBeam` 与 `MetalBadge` 离屏自动暂停；Toast 支持向下滑（与入场同轴）与横向滑关闭；矩阵定位仅滚动容器自身（不再触发整页 `scrollIntoView` 跳转）；全弹窗/抽屉实现 `Tab` 焦点陷阱；长按按钮支持键盘 `Enter`/`Space`；动态更新模考范围下的实际题量与限时（如 `营销基础` 24 题）；OS 深浅色实时联动；保留 v5 全部移动端原生适配。

## 部署到 GitHub Pages

1. 解压 `marketing-quiz-github-pages-v6.zip`，将 `marketing-quiz-v6/` **内部全部文件**（含 `.nojekyll`、`icons/` 与 `.github/` 文件夹）推送或上传至 GitHub 仓库 `main` 分支根目录。
2. 进入仓库 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**（或 `Deploy from a branch` → `main` / `/(root)`）。
