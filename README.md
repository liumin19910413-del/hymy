# 恒奕美源数据中心

当前应用使用 Vue 3 + TypeScript + Vite 构建前端，Fastify + TypeScript 提供 API，SQLite 保存核销和登录会话数据。页面采用清亮、克制、留白充足的 Apple 风格，保留原有拼团、绑定、核销和定时推送能力。

## 技术栈与开发

- Node.js 22.12+
- Vue 3 + Vite + TypeScript + Element Plus
- Fastify + TypeScript
- SQLite (`better-sqlite3`)
- ExcelJS
- Vitest

首次运行：

```bash
npm install
npm run build
npm start
```

开发时分别启动 API 和 Vite：

```bash
npm run dev
npm run dev:web
```

完整校验：

```bash
npm run build
npm test
```

## 网页登录与两步验证

网页登录按 [MG CLI 登录规范](https://mg-cli.meimeifa.com/llm.txt) 调用 `MG_CENTER_BASE_URL`（默认 `https://mg-cli.meimeifa.com`）：先读取 `/api/auth/wechat/config`，再校验访问者的 MG/OA 账号和密码。开启强制两步验证时，页面会提供微信验证链接；如果该账号支持短信，也可发送并输入 4 位验证码。验证通过后才创建本站会话。验证链接约 5 分钟有效，失效后重新登录即可。页面刷新可继续未过期的验证；本站服务重启后需要重新发起验证。

`MG_SALON_ACCOUNT` / `MG_SALON_PASSWORD` 继续用于后台拉取门店数据，不是网页登录账号。原先配置的 `BOARD_LOGIN_ACCOUNT_*` 不再用于网页登录；访问者必须使用自己的 MG 账号。无需给每个访问者在 `.env` 中配置密码。需要排查登录时，可查看成功登录审计日志；日志不会记录 MG 令牌、短信验证码或待验证票据。

## 绑定数据定时推送

这个任务用于定时生成绑定数据播报，并通过私域宝推送。默认推送内容为：

- 当天门店总数据：总绑定数、已获手机号、未获取手机号
- 截止当前累计数据：总绑定数、有手机号、无手机号
- TOP20 合伙人绑定数据：按当天绑定数排序

推送会分 3 条发送。

第一条：

```text
恒奕美源绑定数据播报
日期：2026-06-14
生成时间：2026/6/14 21:35:29

【截止当前累计】
总绑定：3526
有手机号：1676
无手机号：1850
手机号获取率：47.5%

【今日新增】
总绑定：108
有手机号：29
无手机号：79
手机号获取率：26.9%
```

第二条：

```text
今日合伙人绑定 TOP1-10

1. 合伙人A
绑定 100｜有号 80｜无号 20

2. 合伙人B
绑定 90｜有号 60｜无号 30
```

第三条：

```text
今日合伙人绑定 TOP11-20

11. 合伙人K
绑定 20｜有号 12｜无号 8
```

## 1. 配置本地环境

```bash
cp .env.example .env
```

把真实账号、密码、私域宝手机号、机器人 ID、好友 ID 填到 `.env`。不要提交 `.env`。

私域宝相关配置：

```bash
MG_SALON_ACCOUNT=门店账号
MG_SALON_PASSWORD=门店密码
MG_SYB_HANDSET=私域宝登录手机号
MG_SYB_ROBOT_ID=机器人ID
MG_SYB_SENDER_IDS=好友ID1,好友ID2
# 网页登录使用访问者自己的 MG 账号；门店账号只供后台拉取数据
```

如果只推一个好友，也可以继续使用旧字段 `MG_SYB_SENDER_ID`。如果推群，使用 `MG_SYB_GROUP_ID`，并留空 `MG_SYB_SENDER_IDS` / `MG_SYB_SENDER_ID`。

## 2. 配置数据源

当前脚本支持两种输入。

文件模式：

```bash
BINDING_DATA_FILE=./data/binding-sample.json
BINDING_LIST_PATH=data.list
BINDING_STATUS_FIELD=status
BINDING_VALID_STATUS_VALUES=1
BINDING_PHONE_FIELD=phone,mobile,handset,tel
BINDING_DATE_FIELD=created_at
PARTNER_NAME_FIELD=retail_store_name
PARTNER_ID_FIELD=retail_store_id
TOP_PARTNER_LIMIT=20
```

接口模式：

```bash
BINDING_DATA_FILE=
BINDING_DATA_URL=https://example.com/api/bindings
BINDING_DATA_METHOD=GET
BINDING_DATA_LOGIN=lite
MG_SALON_ACCOUNT=门店账号
MG_SALON_PASSWORD=门店密码
```

`BINDING_DATA_LOGIN=lite` 会由服务端登录 lite 后台获取绑定接口认可的 `token`，并写入请求 query；不要把浏览器里过期的 `token` / `session_token` 固定在配置里当长期凭证使用。

绑定统计默认只计入 `status=1` 的有效记录，`status=0` 会从累计、今日、昨日和合伙人 TOP 排名中排除。

如果数据源明确要求 MG Center Bearer 鉴权，再改用：

```bash
BINDING_DATA_LOGIN=mg
MG_CENTER_ACCOUNT=后台账号
MG_CENTER_PASSWORD=后台密码
BINDING_DATA_AUTH_HEADER=authorization-bearer
```

如果接口直接返回汇总字段，可以改用：

```bash
TOTAL_BINDINGS_PATH=data.total
PHONE_OBTAINED_PATH=data.withPhone
PHONE_MISSING_PATH=data.withoutPhone
```

## 3. 本地测试

只生成消息，不发送：

```bash
npm run push:binding:dry
```

正式发送：

```bash
npm run push:binding
```

正式发送时脚本会按顺序执行：

```text
salon-login -> salon-syb-list -> salon-syb-send
```

## 4. 安装本地定时任务

这一节只适用于 Mac 本机。如果部署到阿里云 ECS，请使用后面的「阿里云定时推送」。

默认每天 09:00 执行：

```bash
bash scripts/install-launchd.sh
```

自定义时间，例如每天 20:00，并且只推总览 + TOP10：

```bash
SCHEDULE_HOUR=20 SCHEDULE_MINUTE=0 PUSH_MODE=top10 bash scripts/install-launchd.sh
```

查看日志：

```bash
tail -f logs/binding-push.log
tail -f logs/binding-push.error.log
```

卸载：

```bash
launchctl unload ~/Library/LaunchAgents/com.local.hengyi-meiyuan.binding-push.plist
rm ~/Library/LaunchAgents/com.local.hengyi-meiyuan.binding-push.plist
```

## 5. 拼团订单看板网页

新增一个本地榜单网页，用来查看「本月截止当前」的全部拼团订单，并支持按拼团商品名和时间范围筛选。

门店口径：

- 门店账号沿用前面绑定数据推送的同一套 `MG_SALON_ACCOUNT` / `MG_SALON_PASSWORD`
- 拼团榜单不单独配置第二套门店账号
- `GROUPBUY_DATA_URL` 中的 `salon_id` / `brand_id` 要和这个门店保持一致
- 拼团接口额外需要服务端维护 `GROUPBUY_SESSION_TOKEN`，普通用户页面不暴露凭证更新入口

统计口径：

- 默认看本月 1 日至今天
- 默认看全部拼团商品；页面顶部可按拼团商品名搜索
- 页面顶部可筛选开始日期 / 结束日期
- 只统计系统有效订单：订单 `status=7` 或 `status=200`，且无退款
- 交易关闭、退款完成、退款成功、已退款、退款关闭、未支付订单不统计
- 拼团汇总按拼团商品名聚合展示开团数、订单数、金额、已成团、未成团、成团率
- 未成团列表支持按团长、手机号、标题搜索，超过 20 条时分页展示

启动：

```bash
npm run groupbuy:board
```

健康检查：

```bash
npm run health
```

打开：

```text
http://127.0.0.1:8787/groupbuy
```

页面包含：

- 本月默认汇总：有效订单、有效金额、开团数、已成团数、未成团数、成团率
- 拼团汇总：默认按拼团商品名展示全部拼团订单
- 未成团：支持按团长、手机号、标题搜索，20 条一页分页展示
- 已成团：展示当前筛选范围内已成团团长
- 绑定数据：展示累计绑定、累计有手机号、累计无手机号、今日绑定、昨日绑定，以及所有合伙人 20 条一页分页列表
- 团购核销：手动导入完整历史销售表和核销表，按水单号去重并持久化展示原始数据

### 团购核销历史原表初始化

第一次由业务人员人工从源系统导出两份完整历史 Excel，再进入看板的「团购核销」页面分别上传：

1. 销售原表：必须包含 `水单号`，支持 `.xlsx` / `.xlsm`。
2. 核销原表：必须包含 `水单号`，支持 `.xlsx` / `.xlsm`。

系统会保留原始文件并写入 SQLite。销售原表以“水单号 + 疗程卡号”为唯一键；核销原表的每个原始行都逐条保留，整行完全相同的记录也不会合并。为保持增量幂等，核销记录使用“水单号 + 整行内容指纹 + 同内容出现序号”识别。处理第三张表时，系统从“套餐信息/套餐名称”拆出数字字母卡号，并在三个金额字段后增加“异常”列，记录重复、缺卡号、未匹配和金额问题。

默认数据位置：

```text
data/reconciliation.sqlite
data/reconciliation-uploads/
```

这两个路径包含正式历史数据，部署和迁移时必须纳入备份，但不要提交到 Git。系统会从两张原表增量生成独立的“处理后的核销表”，不会改写原始数据。销售与核销通过套餐卡号关联：售价 980 的套餐按 10 次、售价 399 的套餐按 2 次、其他套餐按 1 次拆出单次金额。核销项目末尾带 `*N`（一次性核销多次）时仍保留一行，处理后的核销表会把项目名和次数拆成两列显示；真实抵扣金额、微信付、积分付按“单次金额 × 本次核销次数”计算并保留两位小数。已成功且金额正确的记录不重算，未匹配和异常记录会在后续导入后重试。

可选配置：

```bash
GROUPBUY_BOARD_PORT=8787
GROUPBUY_BOARD_HOST=127.0.0.1
RECONCILIATION_DATA_DIR=data
RECONCILIATION_UPLOAD_MAX_MB=80
GROUPBUY_DEFAULT_KEYWORD=
GROUPBUY_DATA_URL=https://api-sy-z1.meimeifa.com/salon/order/mall/groupbuy/get?page=1&page_size=100&begin_date=&end_date=&order_status=&order_by=order&salon_id=18695&query_type=1&query=&brand_id=1637
GROUPBUY_PAGE_SIZE=100
GROUPBUY_MAX_PAGE=100
GROUPBUY_SESSION_TOKEN=管理员维护的拼团后台 session_token
GROUPBUY_AUTO_REFRESH=true
GROUPBUY_REFRESH_COMMAND=
GROUPBUY_REFRESH_TIMEOUT_MS=30000
GROUPBUY_ALLOW_BROWSER_SESSION_UPDATE=false
GROUPBUY_ORDER_STATUS_VALUES=,100
GROUPBUY_SUCCESS_ORDER_STATUS_VALUES=100
GROUPBUY_EFFECTIVE_ORDER_STATUS_VALUES=7,200
```

如果接口字段和默认识别字段不一致，可以在 `.env` 中覆盖字段映射，例如：

```bash
GROUPBUY_LIST_PATH=response.data
GROUPBUY_TITLE_FIELD=groupbuy_record.title,title,goods_name,activity_title
GROUPBUY_STATUS_FIELD=order_status_text,status_text,pay_status_text,refund_status_text,after_sale_status_text,pay_status,refund_status,after_sale_status
GROUPBUY_INVALID_ORDER_STATUS_VALUES=0,-1,closed,cancel,canceled,交易关闭,退款完成,退款成功,已退款,退款关闭
GROUPBUY_EFFECTIVE_ORDER_STATUS_VALUES=7,200
GROUPBUY_CLOSED_STATUS_VALUES=交易关闭,退款完成,退款成功,已退款,退款关闭,已关闭,0,-1
GROUPBUY_AMOUNT_UNIT=cent
```

### 独立部署

这个榜单可以独立部署成一个 Node.js Web 服务。

刷新机制：

- 进入页面时，浏览器会请求 `/api/groupbuy` 拉一次最新数据
- 点击页面右上角「刷新数据」时，会再次请求 `/api/groupbuy`
- 后端每次请求都会实时调用拼团接口，不读旧缓存

部署时不能只部署前端静态文件，因为真实 `token` / `session_token` 不能暴露给浏览器，必须使用 `dist/server/index.js` 的 Fastify 后端代理拉取数据。

服务器环境变量示例：

```bash
MG_SALON_ACCOUNT=绑定推送同一套门店账号
MG_SALON_PASSWORD=绑定推送同一套门店密码
GROUPBUY_SESSION_TOKEN=管理员维护的拼团后台 session_token
GROUPBUY_AUTO_REFRESH=true
GROUPBUY_REFRESH_COMMAND=
GROUPBUY_ALLOW_BROWSER_SESSION_UPDATE=false
GROUPBUY_BOARD_HOST=127.0.0.1
GROUPBUY_BOARD_PORT=8787
APP_BASE_PATH=/hymy
```

启动：

```bash
npm run groupbuy:board
```

部署后访问：

```text
https://ai1688.tech/hymy/
```

如果 `session_token` 过期，服务端会先自动重新登录并重试一次；如果刷新来源没有返回拼团接口认可的 `session_token`，普通用户页面才展示“拼团数据正在维护”，不会要求用户复制或粘贴任何后台请求。

### 稳定性策略

服务端实时请求上游接口，避免页面展示旧缓存数据：

- 上游接口请求默认 25 秒超时，可用 `UPSTREAM_TIMEOUT_MS` 调整
- 拼团和绑定接口每次刷新 / 查询都会重新请求上游接口
- 如果拼团接口判断授权过期，服务端会自动执行刷新并重试一次
- 默认刷新方式会复用门店账号调用拼团后台 `loginCenter` + `toggle`，自动生成新的服务端会话并重试；如果后续需要专门刷新来源，可用 `GROUPBUY_REFRESH_COMMAND` 接入自定义刷新命令
- 如果自动刷新仍失败，用户页面会展示维护提示，避免把上次成功数据误认为当前最新数据
- `/healthz` 可用于 Nginx、systemd 或人工巡检确认 Node 服务还活着
- 接口业务错误会区分授权过期、上游错误、请求超时，不再只显示泛泛的 500

建议生产环境配置：

```bash
BOARD_SESSION_TTL_HOURS=12
UPSTREAM_TIMEOUT_MS=25000
GROUPBUY_BOARD_HOST=127.0.0.1
GROUPBUY_BOARD_PORT=8787
APP_BASE_PATH=/hymy
GROUPBUY_AUTO_REFRESH=true
```

自定义刷新命令示例：

```bash
GROUPBUY_REFRESH_COMMAND='node scripts/refresh-groupbuy-session.mjs'
```

命令输出支持 JSON 或 URL，例如：

```json
{"token":"...", "session_token":"..."}
```

如果管理员需要临时从页面更新 `session_token`，必须先显式配置：

```bash
GROUPBUY_ALLOW_BROWSER_SESSION_UPDATE=true
```

生产环境默认保持 `false`，避免普通登录用户修改服务端拼团凭证。

管理员处理 `GROUPBUY_SESSION_TOKEN` 过期：

1. 在服务端更新 `/www/wwwroot/hymy/.env` 中的 `GROUPBUY_SESSION_TOKEN`
2. 重启服务：

```bash
sudo systemctl restart hengyi-groupbuy-board
```

### 阿里云 ECS 部署建议

推荐部署形态：

```text
用户浏览器 -> Nginx /hymy/ -> Node 127.0.0.1:8787/hymy/
```

项目内已提供四个模板：

- `deploy/hengyi-groupbuy-board.service`：systemd 服务，负责开机自启、异常重启、写日志
- `deploy/hengyi-binding-push.service`：systemd 单次推送任务，负责执行每日绑定数据播报
- `deploy/hengyi-binding-push.timer`：systemd 定时器，默认每天 20:00 触发推送
- `deploy/nginx-hengyi-groupbuy-board.conf`：安装到现有宝塔站点 extension 目录的 `/hymy/` 反向代理配置

当前阿里云宝塔服务器目录示例：

```bash
sudo mkdir -p /www/wwwroot/hymy
sudo cp -R . /www/wwwroot/hymy
cd /www/wwwroot/hymy
sudo cp .env.example .env
sudo vim .env
```

当前服务器的 Node.js 来自宝塔 nvm，systemd 模板已固定使用：

```text
/www/server/nvm/versions/node/v22.20.0/bin/node
```

登录校验调用项目内固定版本的 `yz-mg-cli`，不依赖运行时访问 npm Registry。模板里的 Node 路径仍需保持为宝塔 nvm 的实际安装路径，不要改回 `/usr/bin/node`。

`.env` 填好后安装看板服务和定时推送：

```bash
sudo bash scripts/install-systemd.sh
```

如果不用安装脚本，也可以手动执行：

```bash
sudo cp deploy/hengyi-groupbuy-board.service /etc/systemd/system/hengyi-groupbuy-board.service
sudo cp deploy/hengyi-binding-push.service /etc/systemd/system/hengyi-binding-push.service
sudo cp deploy/hengyi-binding-push.timer /etc/systemd/system/hengyi-binding-push.timer
sudo systemctl daemon-reload
sudo systemctl enable --now hengyi-groupbuy-board
sudo systemctl enable --now hengyi-binding-push.timer
sudo systemctl status hengyi-groupbuy-board
sudo systemctl list-timers --all hengyi-binding-push.timer
```

查看服务日志：

```bash
sudo journalctl -u hengyi-groupbuy-board -f
sudo tail -f /www/wwwroot/hymy/logs/groupbuy-board.out.log
sudo tail -f /www/wwwroot/hymy/logs/groupbuy-board.err.log
```

### 阿里云定时推送

部署到阿里云后，绑定数据推送不再依赖你本机开机。只要 ECS 正常运行，`hengyi-binding-push.timer` 会每天触发 `hengyi-binding-push.service`。

默认推送时间是服务器时间每天 20:00。建议先把服务器时区设为上海：

```bash
timedatectl
sudo timedatectl set-timezone Asia/Shanghai
```

手动试跑一次正式推送：

```bash
sudo systemctl start hengyi-binding-push.service
```

只看最近一次推送结果：

```bash
sudo journalctl -u hengyi-binding-push.service -n 100 --no-pager
sudo tail -n 100 /www/wwwroot/hymy/logs/binding-push.log
sudo tail -n 100 /www/wwwroot/hymy/logs/binding-push.error.log
```

查看下一次什么时候推送：

```bash
sudo systemctl list-timers --all hengyi-binding-push.timer
```

修改推送时间：

```bash
sudo vim /etc/systemd/system/hengyi-binding-push.timer
sudo systemctl daemon-reload
sudo systemctl restart hengyi-binding-push.timer
```

如果只想推总览 + TOP10，把 `/etc/systemd/system/hengyi-binding-push.service` 里的 `ExecStart` 改成：

```text
ExecStart=/www/server/nvm/versions/node/v22.20.0/bin/node /www/wwwroot/hymy/scripts/push-binding-stats.mjs --top10-only
```

然后执行：

```bash
sudo systemctl daemon-reload
```

部署 Nginx 后检查：

```bash
curl http://127.0.0.1:8787/healthz
curl http://服务器IP/healthz
```
