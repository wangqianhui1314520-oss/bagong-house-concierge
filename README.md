
# 巴公房子 · 双语住客助手 V5.0（SAIG 2026 · #32）

> 一台电脑上的双角色酒店演示：住客端（扫码/网页）中英双语问询、语音对话、客房服务工单；员工端在线接待、人工接管与工单闭环。

## 一、评委速览

| 检查项 | 状态 | 说明 |
| --- | --- | --- |
| 📱 手机适配 | ✅ 达标 | 手机端完成与评价；页面响应式（`web/style.css`、`desk.css`、`staff.css`） |
| 🌗 白色 / 深色双主题 | ⚠️ 仓库未含 | 本仓库 `web/` 暂无主题切换文件（本地工作目录已新增 `web/theme.js`，尚未提交同步，待补） |
| 🐙 提交到 GitHub | ✅ 达标 | 即本仓库（公开） |
| 🧾 代码管理 | ✅ 达标 | Git 历史完整；`tests/` 17 个测试与用例（172 双语标准题等） |
| 🤖 AI 模型声明 | ✅ 已写明 | 默认本地优先检索（不配云模型也能用）；可选 **Kimi**（`kimi.py` 固定 `kimi-k3.1-pro`，SSE 流式，员工确认后才发送）；语音复用本机贾维斯语音模块 |
| 🖥️ 前后端分离 | ✅ 达标 | 前端 `web/`（住客端 + 员工端静态页）；后端 Python `server.py`（双端口 8832 / 8833） |
| 🗄️ 数据库 | ✅ 达标 | SQLite：`%LOCALAPPDATA%\BagongHouse\concierge-v4.sqlite3`（账号、收藏、工单、评分、知识覆盖项） |
| 🎬 演示视频 | ⚠️ 无视频 | `交付资料/五张关键截图/` 5 张 + `交付资料/补充演示/` 11 张 + `测试记录.txt` + `一页说明.pdf` |

## 二、项目亮点

- **双角色双端口**：住客端（8832）与员工端（8833）同机运行；在线接待同屏保留排队、接入、双语知识库与 AI 草稿。
- **本地优先检索**：172 个双语标准题 + 1,029 条口语短语 + 88 个改写题（含 48 题新增）测试；AI 草稿须员工确认后发送，转人工只交接匿名主题、语言和编号。
- **工单闭环**：住客提交 → 员工接单/处理/完成 → 住客评价一次；运营统计取自 SQLite 实际工单。
- **六大知识主题**：老楼历史与修缮、汉口出行与知音号、老楼语音导览、语音对话、六类客房服务、双语知识维护。
- 隐私：不发送账号、密码、工单或完整历史；密钥走 Windows 凭据（`keyring_win.py`）。

## 三、文件清单与说明

| 文件 / 目录 | 说明 |
| --- | --- |
| `README.md` | 本文件 + 原说明（三分钟体验、测试结果） |
| `server.py` | Python HTTP 服务：住客端 8832 / 员工端 8833，静态页 + API |
| `service.py` | 业务服务层 |
| `engine.py` | 本地知识检索 / 匹配 |
| `kimi.py` | 可选 Kimi 云端调用（`kimi-k3.1-pro`，SSE） |
| `keyring_win.py` | Windows 凭据保存 Kimi 密钥 |
| `accounts.py` | 账号注册 / 登录 / 会话（scrypt 哈希） |
| `operations.py` | 运营统计与工单 |
| `voice.py` / `voice_worker.py` | 语音对话与工作进程 |
| `data/knowledge.json` | 双语知识卡 |
| `web/` | 前端 19 个文件：`index.html`（住客端）、`desk.html`（员工端）、`main.js`、`desk.js`、`desk.css`、`staff.js`、`staff.css`、`account.js`/`account.css`、`tour.js`/`tour.css`、`voice.js`/`voice.css`、`mic.js`、`orb.js`、`recorder.js`、`house.svg`、`logo.svg`、`style.css` |
| `tests/` | 17 个测试与用例：`accounts_api.py`、`accounts_browser.py`、`browser.py`、`cloud20.py`、`cloud_cases.py`、`coverage.py`、`evaluate.py`、`test_operations.py`、`voice_api.py`、`voice_browser.py` 与 `guest20.json`、`new48.json`、`v4_fixture.py` 等 |
| `交付资料/` | `一页说明.html/pdf`、`测试记录.txt`、`知识来源.md`、`五张关键截图/` 5 张、`补充演示/` 11 张 |
| `启动巴公住客助手.cmd`、`启动比赛语音.cmd`、`查看前台激活码.cmd`、`配置Kimi密钥.cmd` | Windows 启动 / 语音 / 激活码 / 密钥配置脚本 |

---

<!-- ===== 以下为原 README 正文 ===== -->


# 巴公房子 · 双语住客助手 V5.0（SAIG 2026 · #32）

> 一台电脑上的双角色酒店演示：住客端（扫码/网页）中英双语问询、语音对话、客房服务工单；员工端在线接待、人工接管与工单闭环。

## 一、评委速览

| 检查项 | 状态 | 说明 |
| --- | --- | --- |
| 📱 手机适配 | ✅ 达标 | 手机端完成与评价；页面响应式（`web/style.css`、`desk.css`、`staff.css`） |
| 🌗 白色 / 深色双主题 | ⚠️ 仓库未含 | 本仓库 `web/` 暂无主题切换文件（本地工作目录已新增 `web/theme.js`，尚未提交同步，待补） |
| 🐙 提交到 GitHub | ✅ 达标 | 即本仓库（公开） |
| 🧾 代码管理 | ✅ 达标 | Git 历史完整；`tests/` 17 个测试与用例（172 双语标准题等） |
| 🤖 AI 模型声明 | ✅ 已写明 | 默认本地优先检索（不配云模型也能用）；可选 **Kimi**（`kimi.py` 固定 `kimi-k3.1-pro`，SSE 流式，员工确认后才发送）；语音复用本机贾维斯语音模块 |
| 🖥️ 前后端分离 | ✅ 达标 | 前端 `web/`（住客端 + 员工端静态页）；后端 Python `server.py`（双端口 8832 / 8833） |
| 🗄️ 数据库 | ✅ 达标 | SQLite：`%LOCALAPPDATA%\BagongHouse\concierge-v4.sqlite3`（账号、收藏、工单、评分、知识覆盖项） |
| 🎬 演示视频 | ⚠️ 无视频 | `交付资料/五张关键截图/` 5 张 + `交付资料/补充演示/` 11 张 + `测试记录.txt` + `一页说明.pdf` |

## 二、项目亮点

- **双角色双端口**：住客端（8832）与员工端（8833）同机运行；在线接待同屏保留排队、接入、双语知识库与 AI 草稿。
- **本地优先检索**：172 个双语标准题 + 1,029 条口语短语 + 88 个改写题（含 48 题新增）测试；AI 草稿须员工确认后发送，转人工只交接匿名主题、语言和编号。
- **工单闭环**：住客提交 → 员工接单/处理/完成 → 住客评价一次；运营统计取自 SQLite 实际工单。
- **六大知识主题**：老楼历史与修缮、汉口出行与知音号、老楼语音导览、语音对话、六类客房服务、双语知识维护。
- 隐私：不发送账号、密码、工单或完整历史；密钥走 Windows 凭据（`keyring_win.py`）。

## 三、文件清单与说明

| 文件 / 目录 | 说明 |
| --- | --- |
| `README.md` | 本文件 + 原说明（三分钟体验、测试结果） |
| `server.py` | Python HTTP 服务：住客端 8832 / 员工端 8833，静态页 + API |
| `service.py` | 业务服务层 |
| `engine.py` | 本地知识检索 / 匹配 |
| `kimi.py` | 可选 Kimi 云端调用（`kimi-k3.1-pro`，SSE） |
| `keyring_win.py` | Windows 凭据保存 Kimi 密钥 |
| `accounts.py` | 账号注册 / 登录 / 会话（scrypt 哈希） |
| `operations.py` | 运营统计与工单 |
| `voice.py` / `voice_worker.py` | 语音对话与工作进程 |
| `data/knowledge.json` | 双语知识卡 |
| `web/` | 前端 19 个文件：`index.html`（住客端）、`desk.html`（员工端）、`main.js`、`desk.js`、`desk.css`、`staff.js`、`staff.css`、`account.js`/`account.css`、`tour.js`/`tour.css`、`voice.js`/`voice.css`、`mic.js`、`orb.js`、`recorder.js`、`house.svg`、`logo.svg`、`style.css` |
| `tests/` | 17 个测试与用例：`accounts_api.py`、`accounts_browser.py`、`browser.py`、`cloud20.py`、`cloud_cases.py`、`coverage.py`、`evaluate.py`、`test_operations.py`、`voice_api.py`、`voice_browser.py` 与 `guest20.json`、`new48.json`、`v4_fixture.py` 等 |
| `交付资料/` | `一页说明.html/pdf`、`测试记录.txt`、`知识来源.md`、`五张关键截图/` 5 张、`补充演示/` 11 张 |
| `启动巴公住客助手.cmd`、`启动比赛语音.cmd`、`查看前台激活码.cmd`、`配置Kimi密钥.cmd` | Windows 启动 / 语音 / 激活码 / 密钥配置脚本 |

---

<!-- ===== 以下为原 README 正文 ===== -->

# 巴公房子 · 双语住客助手 V5.0

**一台电脑上的双角色酒店演示。** 打开 [住客端](http://127.0.0.1:8832/) · [员工端](http://127.0.0.1:8833/) · [一页说明](交付资料/一页说明.pdf) · [验收记录](交付资料/测试记录.txt)。

## 三分钟体验

| 住客提问 | 看到的结果 |
|---|---|
| 在汉口，去古德寺要到哪站下？知音号是过江轮渡吗？ | 区分地铁路线和演出码头，展开两份公开出处。 |
| What time does breakfast end? Can I leave my suitcase after checkout? | 英文分句回应两件事，标明须知是比赛演示示例。 |
| 能再给我两瓶矿泉水吗？ | 服务卡预填 2 瓶；登录并确认后才进入前台。前台接单、处理、完成，住客评价。 |
| 今晚套房还有房吗？ | 没有实时库存，提供转人工入口。 |

![汉口出行双问题及两份来源](交付资料/补充演示/汉口出行与知音号.png)
![工作人员接待匿名咨询](交付资料/五张关键截图/04-人工接管与改稿.png)

## 第一次使用

**不配置云模型也能使用知识检索、工单和前台。** 从 GitHub 的 Code → Download ZIP 下载并解压；Windows 终端进入含 server.py 的目录，运行以下命令即可仅用内置双语卡启动，浏览器打开两个本机页面。启用云模型与语音见下文。

~~~powershell
python -B -X utf8 server.py --no-ai --open
~~~


1. Windows x64，建议 Python 3.11+（需具备 sqlite3 和 hashlib.scrypt）。完整解压到本地，双击「启动巴公住客助手.cmd」，保留窗口。浏览器推荐 Edge。旧版 8732/8733 不共用本版账号或接待队列。
2. 住客：右上「登录 / 注册」→「注册」，用 **2–24 位昵称** 和 **8–128 位密码**。昵称用中文、英文字母、数字、下划线或连字符，至少有一个汉字或字母；不使用连续 6 位数字。不要使用证件、真实姓名、电话或房号。无需登录也可以问答、导览和转人工。
3. 员工：首次在本机双击「查看前台激活码.cmd」，在员工端输入窗口显示的一次性码，设置 2–24 位员工账号（如“前台”“admin”或 2–10 位数字工号）和 8–128 位密码。10 分钟有效，重复生成会使旧码作废。初始化后直接登录。没有通用密码，也不接受住客账号登录员工端。本演示为单个前台席位。若忘记前台密码，在安装目录运行 python -B -X utf8 accounts.py --reset-staff，按提示设置，旧会话即失效。
4. 云端 Kimi 在本机沿用已有 Windows 凭据，换电脑先运行「配置Kimi密钥.cmd」。不要把密钥写入网页或文档。使用 python -B server.py --local --open 强制关闭云模型；启动其他模式前先退出同端口进程。
5. 公开演示运行「启动比赛语音.cmd」，住客/员工端口 **8932/8933**。英语使用本机 Windows 系统音色。两个启动入口共用账号、收藏、工单和须知，但会话 Cookie 和人工队列按端口独立。演示时两页务必选同一组。

## 从问答到服务

- 住客说“请送两条毛巾”或 “Two towels, please”。页面建议服务并预填数量，仍必须登录、核对并确认。不会因为说了一句话就下单。
- 六类服务：毛巾、饮用水、枕头、客房清洁、设施报修、延迟退房。前三项可选 1–5。工单与房号及支付系统无绑定；申请不等于获批，也没有通知实际酒店。
- 在「我的工单」查看进度与时间线，未接单时可撤销；员工「服务工单」依次接单、处理、完成，住客仅能对自己的已完成工单评价一次。运营统计取自 SQLite 实际工单，不预填客流。
- 「我的收藏」保存常用资料卡 ID，语言偏好和工单跨登录保留。「个人中心」可修改密码、退出。账号变化时清空页面会话。前台看不到住客账号、AI 问答历史和语音。
- 「在线接待」同屏保留排队、接入、双语知识库和 AI 草稿。转人工只交接匿名主题、语言和编号，人工消息不传给模型，结束即清除；闲置 30 分钟后下一次队列操作会清理。草稿由员工确认后发送。
- 知识库 86 张。42 张演示须知和操作说明允许前台同时编辑中英文、发布和恢复原文；并发更新有版本冲突提示。另 44 张带来源的公开资料只读。政策仅供比赛演示，须由酒店核准后再实际使用。
- 「老楼语音导览」五段可切换语言：茶商兄弟、大小巴公、红砖修复、老木门、万里茶道。带原文来源、分段播放及问答入口。资料出处包括[武汉市政府开业报道](https://www.wuhan.gov.cn/sy/whyw/202412/t20241206_2494358.shtml)和[修缮记录](https://www.wuhan.gov.cn/sy/whyw/202205/t20220525_1976737.shtml)。AI 辅助制作插画、双语内容和代码。

## 知识库与验证方法

[知识库](data/knowledge.json)按入住、设施、周边、交通、历史分组。公开卡附中英文来源名和原文链接；[来源索引](交付资料/知识来源.md)按原文合并，便于查证。酒店服务和账号卡描述演示规则，不代表酒店正式政策。前台可按“我的工单在哪儿”等口语关键词查卡。

本地优先匹配明确且唯一的短语，其他输入按分词、词频、目的地和上下文检索。测试分别核对 172 个双语标准题、1,029 个已编入口语短语和 88 个改写题，其中[新增 48 题](tests/new48.json)与预置问句做去重校验。另测热水故障与饮用水、取消预订与取消工单、模型数字校验等边界。这些是本地回归结果，不是云模型或现场准确率。

## 模型、语音与数据

真实网关由 kimi.py 固定选择 kimi-k3.1-pro，前端没有模型密钥。问题通过敏感特征检查后，与上次公开主题和最多八张候选卡的答案一起发给模型，不发送账号、密码、工单或完整历史。前端先展示本地预览，再接收 SSE 转 NDJSON 流式文本，分句合成语音。资料、模型都可能有误，价格、余房和例外情况交前台确认。

本机语音复用已安装的贾维斯语音模块，不读取其记忆、账号或声纹。默认路径 D:\Jarvis，可通过 BAGONG_JARVIS_HOME 更改。需要其 venv/Scripts/python.exe、jarvis/tts.py、SenseVoice int8 (2025-09-09) 与 Silero 模型，sherpa-onnx、numpy、scipy、FFmpeg、本机 Windows 中文音色。普通版还用 Piper 的 jarvis-high 英文模型，按本机 NOTICE.md 仅限个人非商业使用，未打包。比赛启动入口用 Windows 英语系统音色替代。没有这些依赖时仍能打字和使用账号、工单、知识库。可将本地千问和 llama.cpp 放在 model 下，或将 BAGONG_MODEL_DIR 指向已有的 model 目录，包含 models/qwen.gguf 与 runtime/llama-server.exe。源码包不含这些二进制依赖。

仅点击语音对话时申请麦克风。静音约 0.9 秒自动发出，可开启「发送前核对」；语音播放和收音交替进行，点「打断重说」中止播放。聆听时说“再说一遍”“结束语音”或“请帮我联系前台”。录音只在本机内存中处理，应用不写音频文件；文字提问可能发往云端，勿透露隐私。

账号数据库默认位于 %LOCALAPPDATA%\BagongHouse\concierge-v4.sqlite3，BAGONG_DATA_DIR 可指定其他私有目录。账号、收藏、工单及评分、已发布双语覆盖项保存在本机；退出不会删除它们。密码仅保存独立盐和 scrypt 摘要；会话随机生成，服务端存摘要，住客 24 小时、员工 8 小时。登录限速，改密撤销旧登录。Cookie 使用 HttpOnly 和 SameSite=Strict，后端校验角色、端口和工单归属。实现参考 [OWASP 密码存储](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)和[会话管理](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)。仅限回环 HTTP 演示；不要将此本地服务直接暴露至公网。上线还需独立站点 HTTPS、门店授权、每名员工独立权限、核验入住绑定与数据清理制度。

## 测试与恢复

~~~powershell
python -B -X utf8 tests/accounts_api.py
python -B -X utf8 tests/test_operations.py
python -B -X utf8 tests/coverage.py
python -B -X utf8 tests/accounts_browser.py
python -B -X utf8 tests/signup_browser.py
# 以下两项实际使用已配置的 Kimi 账户；语音测试需已启动本机端口。
python -B -X utf8 tests/browser.py
python -B -X utf8 tests/voice_browser.py 8832
~~~

浏览器测试依赖 Edge 和 Python Playwright。账号测试使用临时数据库，语音测试用合成声音和模拟麦克风。五张截图见[交付资料](交付资料/)，不是酒店实际接待数据。评分和正式提交以赛事现场为准。
