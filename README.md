# 市场营销 500 题 · 极速交互刷题平台

全量内置 **500 道市场营销精选试题**（260 道单选题 + 240 道判断题，自动划分为 7 大核心章节），零构建依赖，开箱即用，原生级桌面与移动端体验。

## 核心特性
- **5 大刷题模式**：顺序刷题（自动记忆进度）、随机冲刺、模拟考试（50/100 题定时交卷 + 章节掌握度雷达/进度报告）、错题本（支持答对自动移出）、收藏夹。
- **物理级交互与动效**：
  - 1:1 水平手势切题 + Apple WWDC 动量投射与边缘橡皮筋阻力（Rubber-banding）
  - 可拖拽 iOS 风格底部答题卡抽屉（速度感知关闭 + 联动背景淡出 + 随时中途打断）
  - Clip-path 双层无接缝分段模式切换器
  - 非对称长按 1.5s 重置按钮（线性蓄力，松手 200ms 瞬弹）
  - Border Beam 流光边框、Liquid Metal 液态金属徽章、Gooey 液态连击胶囊
  - 键鼠极速模式（键盘快捷键 `1-4`/`A-D`/`←`/`→`/`F`/`M` 零延迟零动画响应）
  - Web Audio 合成微音效 + 移动端触觉震动同帧反馈
- **移动端原生适配**：`100dvh`、`viewport-fit=cover` + 刘海屏安全区、`prefers-color-scheme` 状态栏联动、PWA 桌面安装支持、`prefers-reduced-motion` 无障碍降级。

## 部署到 GitHub Pages（3 步上线）

1. 在 GitHub 新建一个公开仓库（例如 `marketing-quiz`）。
2. 将本项目全部文件推送到 `main` 分支：
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Marketing 500 Quiz App"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/marketing-quiz.git
   git push -u origin main
   ```
3. 打开仓库 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。等待约 30 秒后即可通过 `https://<你的用户名>.github.io/marketing-quiz/` 访问（手机浏览器可“添加到主屏幕”获得原生 App 体验）。
