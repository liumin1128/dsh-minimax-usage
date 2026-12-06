# dsh-minimax-usage

在 DeepSeek Harness (DSH) Web UI 中显示 MiniMax Token Plan 订阅用量。

> Two white concentric rings beside the DSH composer model selector: outer = weekly quota, inner = 5-hour quota.

对话框模型选择器右侧有一个无文字的同心圆环按钮：**外圈 = 周额度**，**内圈 = 5 小时额度**，圆环长度表示已用百分比。悬停显示详情，点击固定展开面板，再点一次或点击外部关闭。

## 特性

- 16px 白色同心圆环，外圈周额度、内圈 5 小时额度，均显示已用百分比。
- 默认不显示文字；悬停显示详情，点击固定面板，Esc 或点击外部关闭。
- 仅当前 provider 为 MiniMax 时显示，复用 **设置 → 模型** 里的订阅 Key。
- Host 缓存 + 失败重试，自动刷新；密钥不会下发到浏览器。

## 数据

- 读取官方 `GET /v1/token_plan/remains` 用量接口。
- 复用 **设置 → 模型** 中已保存的订阅 Key（`MINIMAX_CN_API_KEY` / `MINIMAX_API_KEY`）；Host 先查 `ctx.credentials`，再退回进程环境变量。浏览器拿不到明文。
- 仅当前选中的 provider 为 `minimax-cn`（国内站）或 `minimax`（国际站）时显示。
- 成功后每 60 秒轮询；失败后 15 秒重试。Host 缓存成功结果 60 秒、失败结果 15 秒。

## 展示

- 默认不显示任何文本，只显示两个圆环；圆环直径 16px，与模型选择器的 13px 文字比例协调。
- 外圈取 `current_weekly_remaining_percent` 的补值，内圈取 `current_interval_remaining_percent` 的补值。
- 当前模型名在接口返回的模型列表中存在时优先匹配；否则优先使用 `general` 记录，再退回第一条包含额度的记录。
- 悬停/点击面板显示套餐、重置倒计时、剩余百分比和更新时间。
- 圆环使用纯白 `#fff`，轨道为 22% 不透明度的白色；浅色主题下有一层极淡的暗色描边阴影保证可见。可用 `--mmr-ring-color` 覆盖圆环颜色。
- 加载时轨道轻微呼吸，错误时轨道转为主题错误色，数据过期时按钮右上角出现一个小琥珀点。

## 限制

- 必须使用 Token Plan **订阅 Key**，普通按量付费 API Key 会被接口拒绝。
- 只展示官方返回的当前额度，不做本地扣费修正。
- 内圈固定按 5 小时窗口标注；当前 Token Plan 的 `general` 记录即 5 小时窗口。
- 没有历史曲线、通知或手动刷新按钮；这些不属于本次最小实现。

## 安装

在 DSH **插件** 页面选择 **添加插件**，指向本目录；或由 `plugin_manager` 以本地目录安装。安装后刷新 Web UI 或重启 DSH。

## 包结构

- `index.js` — Host 路由、凭据解析、请求、归一化与缓存。
- `client.js` — `conversation.input.right` 槽位中的圆环组件、悬停面板，以及 60 秒轮询 / 15 秒失败重试。
- `cordis.patch.yml` — 挂载 Host 插件。
- `locale/*.json` — 插件管理器的中英文标题与说明。
- `icon.svg` — 保留 MiniMax 品牌渐变的原创同心圆图标。
- `assets/icon-180.png` — 市场卡片使用的 180×180 位图版本。
- `LICENSE` — MIT。

## Credits

API behavior and the original idea are based on [pan17/dsh-minimax-usage](https://github.com/pan17/dsh-minimax-usage). This repository is an independent, minimal rewrite with a different UI.
