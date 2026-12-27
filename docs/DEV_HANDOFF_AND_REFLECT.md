# StockDojo · Dev Handoff & Engineering Reflection

> **更新时间**：2026-12-27 18:08 (UTC+8)  
> **工作区**：`d:\code\炒股`  
> **远端仓库**：https://github.com/yang5757/stock_trading_learning.git  
> **分支结构**：
> * `main`（`ba2fc47`）：Web 版核心发布基线
> * `feat/wechat-miniprogram`（当前分支）：包含 Web 版多周期长跨度 K 线升级 + ETF 3 位小数精度 + 完整原生微信小程序版（`wechat-miniprogram/`）

---

## Part 1: `dev-handoff`（开发交接文档）

### 1. 当前全量功能与验证基线
* **自动化测试**：`npm.cmd test` **5 个测试套件 / 20 项单测全部通过**（`tradingEngine`, `paperAccount`, `sectors`, `appearance`, `wechat-miniprogram/tests/miniprogram.test.mjs`）
* **Web 生产构建**：`npm.cmd run build`（`tsc -b && vite build`）**零报错通过**
* **小程序语法与资源校验**：`wechat-miniprogram/` 下全部 `.js` 通过 `node --check`，4 个页面 + Canvas 2D 组件 + 8 张 `81×81` TabBar PNG 图标均在单测中完成存在性与 JSON 合法性校验
* **本机后台服务**：Vite Dev Server（`npm.cmd run dev -- --host`）监听 `http://localhost:5173/` 与局域网 `http://192.168.1.15:5173/`

### 2. 本阶段新增交付清单（`feat/wechat-miniprogram`）
1. **Web & 小程序双端长周期历史 K 线升级**
   * [server/marketProxy.ts](server/marketProxy.ts)、[cloudfunctions/marketProxy/index.js](wechat-miniprogram/cloudfunctions/marketProxy/index.js)、[LivePaperTrading.tsx](src/components/LivePaperTrading.tsx)、[CandlestickChart.tsx](src/components/CandlestickChart.tsx)
   * 新增 **月K（`month`）** 与服务端自动分段拼接（突破腾讯单次 640 根上限）：
     * `日K`：`近3月 (65)` / `近1年 (250)` / `近3年 (730)` / `近5年 (1250)`
     * `周K`：`近1年` / `近3年` / `近5年` / `近10年 (520)`
     * `月K`：`近3年` / `近5年` / `近10年` / `近20年 (240)`
     * `5分/15分/60分`：`120` / `240` / `320` 根
   * ETF 品种（如 `510300`、`159819`、`562500`）在 Web `lightweight-charts` 与小程序 Canvas 2D 中统一启用 **3 位小数精度**。
2. **原生微信小程序版（`wechat-miniprogram/`）**
   * **零 npm 依赖原生架构**：微信开发者工具直接导入 `d:\code\炒股\wechat-miniprogram` 即可运行。
   * **自研原生 Canvas 2D K 线组件**（`miniprogram/components/kline-chart/`）：Retina 高清绘制、蜡烛图 + 成交量 + `MA5/20/60` + 持仓成本/止损虚线 + 买卖点标注 + 单指平移 + `+/-` 缩放 + 长按/按钮十字光标查坐标。
   * **4 大底部 Tab + 高清图标**：`盲测训练` / `实盘仿真` / `复利实验` / `手册设置`（`miniprogram/images/tabs/` 8 张 4×超采样透明 PNG）+ 专属头像 `wechat-miniprogram/assets/avatar.jpg`。
   * **三种实时行情数据源模式（默认 `direct` 手机直连，永久 0 元免费）**：
     * `direct`（默认）：单次批量 UTF-8 报价（`qt.gtimg.cn/utf8/q=...`，备线 `web.sqt.gtimg.cn/utf8/q=...`）+ 双镜像 K 线（`web.ifzq.gtimg.cn` 备线 `proxy.finance.qq.com/ifzqgtimg`）+ `smartbox.gtimg.cn` 搜索 + `fundf10.eastmoney.com` ETF 前十大重仓股（30 分钟缓存）。手机体验版开启右上角 `··· → 打开调试` 后，Wi-Fi 与 5G 均无需电脑、无需云费用即可使用。
     * `local`：直连本地 Vite 代理（`http://127.0.0.1:5173` 或局域网 IP）。
     * `cloud`：调用内置微信云函数 `cloudfunctions/marketProxy`。

### 3. 已知待办与后续优先级（Next Backlog）
1. **将 `feat/wechat-miniprogram` 合并回 `main`（可选）**：待在 iPhone 纯 5G 下复测新版批量报价 + 双镜像 K 线确认稳定后，可向 `main` 合并。
2. **微信体验版外层图标与永久保留**：使用非游戏类目的个人小程序 AppID 上传 `1.0.0` 并设为体验版，在微信公众平台上传 `wechat-miniprogram/assets/avatar.jpg`，即可替换灰色默认开发版图标并支持长期添加到“我的小程序”。
3. **前后端共享类型收口**：可将 `server/marketProxy.ts` 与 `src/engine/liveTypes.ts` 的行情结构抽到共享模块并补充 `tsconfig.node.json`。
4. **学习训练进度**：用户已完成盲测第 1 关（S 级）、第 2 关（S 级），下一课可进入 **第 3 关《突破、洗盘与拿住大趋势》**（重点训练盈亏比 ≥ 1.8:1 与移动止损持盈）。

### 4. 新会话快速恢复命令（Windows PowerShell）
```powershell
cd d:\code\炒股
git status
npm.cmd test
npm.cmd run build
npm.cmd run dev -- --host
```

---

## Part 2: `dev-reflect`（工程复盘与反思）

### 做得好的地方（Keep Doing）
1. **实机真网对比抓出 5G 并发根因**：通过对比 iPhone 的 Wi-Fi 与 5G 两张截图，注意到 5G 下报价已成功而 K 线为空，迅速锁定“单次拉取 20+ 独立请求撞上微信 10 并发上限”的真因；随后通过实测发现腾讯 **`qt.gtimg.cn/utf8/q=...`** 单次批量 UTF-8 接口，把 20+ 请求压缩为 1 次 1KB 请求，并加上 `proxy.finance.qq.com` K 线备线，从根源解决 5G 拥堵。
2. **免费优先的架构判断**：面对微信云开发仅 1 个月免费且后续有套餐保底费的现实，果断利用体验版调试模式实现 **纯 UTF-8 HTTPS 手机直连模式**，彻底省掉服务器、域名备案和云开发月费。
3. **先探活再编码（零盲猜）**：提前探测腾讯 K 线单次 640 根上限和 `endDate` 向后翻页机制，以及 `[open, close, high, low]` 的非标准字段顺序，一次写对 5 年日K / 10 年周K / 20 年月K 分段拼接。
4. **视觉资产逐张复核**：用 4×超采样 SDF 脚本生成 8 张 `81×81` 透明 PNG 图标并逐张 `read_file` 审查，第一时间发现 `lab-active.png` 箭头略微贴近柱顶并微调间距，真机渲染清晰度媲美原生 App。
5. **用 `wechat-miniprogram/package.json` 隔离模块制**：解决根目录 `"type": "module"` 与微信小程序 CommonJS 模块在 Vitest 下冲突的问题，让小程序引擎与云函数解析器全部纳入统一自动化回归测试。

### 踩过的坑与改进点（Improve Next Time）
1. **微信小程序 AppID 类型陷阱（`mp` vs `mg`）**：微信开发者工具中，即使 `project.config.json` 写了 `"compileType": "miniprogram"`，只要 `appid` 在微信服务端被标记为「小游戏」或「小游戏测试号」，编译器就会强制以 `env: mg` 模式去找 `miniprogram/game.json`。以后引导用户注册/导入小程序时，**第一步就提醒切到左上角「小程序」且类目切勿选「游戏」**。
2. **轮询请求不能吞掉其他接口的报错**：初版 `pages/live/index.js` 在 `_fetchQuotes()` 成功后无条件清空 `apiError: ''`，导致 `_fetchKline()` 的失败提示在 4 秒内被静默覆盖、画面只剩“暂无 K 线数据”。修复后分离了轮询防重叠锁并避免行情成功覆盖 K 线异常。
3. **休市降频保护移动设备**：初版无论开市休市都每 4 秒全量轮询，既耗电又在 5G 占并发槽；已改为开市 5 秒 / 休市 20 秒 + in-flight 互斥锁。
4. **忽略本地 IDE 私有文件**：微信开发者工具会自动生成 `project.private.config.json`，已补充到 `.gitignore` 防止污染版本库。
