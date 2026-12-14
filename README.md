# 腹肌轮计数 · Ab Roller Counter

把手机放进腹肌轮支架，用手机运动传感器自动数次数。支持中英文切换、语音纠正计数、语音报数、悬浮窗和本地训练统计，纯静态前端，无需后端。

在线使用：[abroller.fish95.com](https://abroller.fish95.com)

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/training-zh.png" width="280" alt="中文训练界面" /><br /><sub>训练 · 中文</sub></td>
    <td align="center"><img src="docs/screenshots/training-en.png" width="280" alt="English workout screen" /><br /><sub>Workout · English</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/stats-zh.png" width="240" alt="中文训练统计界面" /><br /><sub>统计 · 中文</sub></td>
    <td align="center"><img src="docs/screenshots/stats-en.png" width="240" alt="English training stats screen" /><br /><sub>Stats · English</sub></td>
  </tr>
</table>

> Put your phone in the ab roller bracket and let its motion sensors count reps. Bilingual (中文 / English), voice count correction, voice announcements, Picture-in-Picture, and on-device stats — a static front-end with no backend.

## 功能

- **自动计数**：基于重力向量夹角检测推拉动作，手机竖放、横放都可以；可调 5 档灵敏度，实时显示倾斜角度。
- **校准与防误触**：开始后保持起始姿势约 1.4 秒完成校准；动作幅度不足、超时或速度异常时不计入次数。
- **声音反馈**：WebAudio 提示音 + 中文/英文语音报数（Web Speech Synthesis）。
- **语音纠正**：训练中直接说数字即可修正当前计数，使用浏览器 Web Speech Recognition，无需 API Key。说「改成 12」「十二」「一共二十次」，或说 "set to twelve"、"change it to twenty five"、"twelve reps" 都可以；应用会在播报时自动屏蔽回声。
- **悬浮窗**：通过 Picture-in-Picture 把计数显示在小窗里，方便边看视频边练。
- **训练统计**：今日次数、近 7 日柱状图、训练次数与最近记录（最多显示 20 条），数据只保存在当前浏览器的 `localStorage`。
- **中英文切换**：右上角语言按钮随时切换，首次访问按浏览器语言自动选择，之后记住选择；界面、提示、语音识别语言与播报语音同步切换。
- **PWA 元数据**：提供 manifest 与图标，可添加到主屏幕使用。

## 项目结构

```text
.
├── index.html                  # 页面结构（语义化标记 + i18n 属性）
├── abroller.html               # 旧路径跳转到首页
├── manifest.webmanifest        # PWA manifest
├── favicon.svg                 # 站点图标
├── _headers                    # Cloudflare Pages 响应头（安全与权限策略）
├── wrangler.toml               # Cloudflare Pages 项目配置
├── .gitignore
├── README.md
├── docs/
│   └── screenshots/            # README 界面截图（中英文训练/统计）
└── assets/
    ├── css/
    │   └── styles.css          # 全部样式（含横屏布局）
    └── js/
        ├── app.js              # 页面装配、事件绑定、统计与悬浮窗渲染
        ├── i18n.js             # 中英文文案字典与静态文本应用
        ├── store.js            # localStorage 读写与日期/统计辅助
        ├── audio.js            # WebAudio 提示音与语音合成报数
        ├── voice.js            # 语音识别生命周期、回声屏蔽、中英文数字解析
        └── motion.js           # 传感器监听、校准、重力向量角度检测状态机
```

模块职责尽量单一：`motion.js` 只产生语义事件（校准、采样、有效次数、无效原因等），`app.js` 负责把这些事件映射为界面文案与声音。修改检测算法、语音解析或文案时基本只需要动对应文件。

## 本地运行

项目使用原生 ES Modules，需要通过 HTTP 服务访问（直接双击 `index.html` 会因 `file://` 模块限制无法加载）：

```bash
python3 -m http.server 8765
# 打开 http://localhost:8765
```

也可以用 Wrangler 本地模拟 Cloudflare Pages：

```bash
npx wrangler pages dev . --port 8788
```

注意：运动传感器、麦克风、悬浮窗都需要安全上下文（HTTPS），并且必须用**手机**打开才能计数。手机上测试建议先部署（或使用 HTTPS 隧道）；电脑浏览器只用于查看统计和界面。

## 部署到 Cloudflare Pages

仓库已包含 `wrangler.toml`（`pages_build_output_dir = "."`），无需构建步骤，直接上传静态目录：

```bash
npx wrangler pages deploy . --project-name abroller --branch main --commit-dirty=true
```

如果通过 GitHub 关联 Cloudflare Pages：

- Framework preset：`None`
- Build command：留空
- Build output directory：`/`
- Production branch：`main`

`_headers` 会在 Pages 上自动生效。自定义域名 `abroller.fish95.com` 需要：

1. 在 Pages 项目的 Custom domains 中绑定 `abroller.fish95.com`；
2. 在 `fish95.com` DNS 中添加 CNAME：`abroller` → `abroller.pages.dev`（建议开启代理）。

## 使用说明

1. 把手机稳固放在支架上，竖放或横放均可。
2. 点「开始训练」，按提示允许「动作与方向」权限，然后保持起始姿势约 1.4 秒完成校准。
3. 推出到位后回位，有效次数会自动 +1 并语音报数。
4. 如果次数记错，开启「语音纠正」后直接说数字即可，例如：
   - 中文：「改成 12」「改成十二」「一共二十次」「不是五，是十二」「二十五」
   - English: "set to 12", "change it to twenty five", "twelve reps", "not five, it's twelve"
5. 练完点「结束并保存」写入统计；「悬浮窗」可在支持的浏览器里打开画中画小窗。

### 权限与数据

- **传感器权限**：iOS Safari 会在点击开始时请求「动作与方向」权限；Android Chrome 一般直接可用。必须 HTTPS。
- **麦克风权限**：仅在开启「语音纠正」并使用语音识别时需要，按站点授予；`abroller.fish95.com` 与 `*.pages.dev` 属于不同站点，需要分别授权。若在 Chrome 中拒绝过，可在地址栏左侧的站点设置里改回「允许」。
- **网络**：语音识别由浏览器提供的在线服务完成，需要网络连接；语音合成与提示音在本地完成。
- **隐私**：训练记录和设置只保存在当前浏览器的 `localStorage`（键名 `abroller-v1`），不会上传到任何服务器。
- **静音开关**：iPhone 打开静音键时系统可能静音网页声音；如听不到提示音，请检查机身静音开关与媒体音量。

### 浏览器支持

- 推荐 Android Chrome / Edge，以及较新的 iOS Safari。
- 语音识别、画中画和传感器权限的可用性取决于浏览器版本；页面会在不支持时显示对应提示。
- 桌面浏览器没有可用的运动传感器，无法完成计数训练，但可以查看统计和切换语言。

## 修改与扩展

- 增删文案或调整翻译：编辑 [assets/js/i18n.js](assets/js/i18n.js)；页面静态文本通过 `data-i18n`、`data-i18n-title`、`data-i18n-aria-label` 关联字典键。
- 调整灵敏度与判定阈值：编辑 [assets/js/motion.js](assets/js/motion.js) 的 `SENS_FACTORS`、`thresholdsFor()` 及 `MIN_DURATION` / `MAX_DURATION`。
- 调整语音数字解析：编辑 [assets/js/voice.js](assets/js/voice.js) 的 `parseSpokenCount()`（中文 `parseSpokenZhCount`，英文 `parseSpokenEnCount`）。
- 调整提示音或播报：编辑 [assets/js/audio.js](assets/js/audio.js)。
- 调整样式与横屏布局：编辑 [assets/css/styles.css](assets/css/styles.css)。
- 数据结构与默认设置：编辑 [assets/js/store.js](assets/js/store.js)。

## 技术栈

原生 HTML / CSS / JavaScript（ES Modules），无运行时依赖、无构建步骤。使用的浏览器 API：

- `DeviceMotionEvent` / `DeviceOrientationEvent`（重力向量倾斜角检测）
- Web Audio API（提示音）与 Web Speech API（语音合成 / 语音识别）
- Screen Wake Lock（训练时保持亮屏）
- Picture-in-Picture + Canvas `captureStream`
- `localStorage`、Web App Manifest

字体通过 Google Fonts 加载 Barlow / Barlow Condensed，离线时回退到系统字体。

## English quick start

```bash
python3 -m http.server 8765   # then open http://localhost:8765
npx wrangler pages deploy . --project-name abroller --branch main --commit-dirty=true
```

Open the site on a phone over HTTPS, place the phone in the bracket (portrait or landscape), tap **Start workout**, hold the starting position for ~1.4s to calibrate, then roll out and return. Toggle the language with the **EN / 中** button in the top-right corner. Enable **Voice fix** to correct the count by saying a number (e.g. "set to twelve"), and **Voice announcements** for spoken rep counts. Stats and settings stay in `localStorage` on the device.
