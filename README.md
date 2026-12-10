# RedirectBudget · 本站目的地治理台

本站目的地用 `{ "kind": "route", "key": "welcome", "section": "start" }` 表示。旧称用 `kind: "name"`，例如 `start-here`。界面展示和核对登记对象，打开书签会显示工作台自己的页面卡片。所有业务样本均为虚构站内登记。发布资料采用可下载的本站引用清单。

## Windows 启动与核对

要求 Node.js 22 或更新版本。没有第三方 npm 依赖。浏览器探针需要本机 Chrome 或 Edge。

```powershell
npm.cmd ci --offline --no-audit --no-fund
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
npm.cmd start
```

打开 [127.0.0.1:4173](http://127.0.0.1:4173)。如端口已占用，设置 `$env:REDIRECT_BUDGET_PORT = "4174"` 再运行启动命令。若 Chrome/Edge 安装在自定义目录，设置环境变量 `REDIRECT_BUDGET_CHROMIUM` 为本机浏览器程序路径。可通过 `npm.cmd run test:browser -- --evidence <本地文件>` 保存当次真实浏览器证据。探针以新的浏览器配置访问临时回环端口。

构建检查演示副本和 JavaScript 语法，生成静态资产与字节哈希索引。启动器验证索引后只在回环地址提供列入索引的静态文件。单元与集成测试直接执行生产决策链。

## 从演示副本开始

1. 在“帮助文章”签发“第一天的服务指南”和“柜台领取说明”。“旧版条目更正”因必需旧页退役而暂缓。
2. 在“资料编排”封装“入门资料包”。占用为 6，同一个领取清单保留两个签发来源。打开新生成的交付记录，下载 JSON；“交付复审”可根据当前正式版做再次投放决定。
3. 在“历史书签”核对“资料领取卡”，同名候选有两个，不能接纳。切换至“入门导览卡”，接纳并打开，工作台显示已确认的“开始使用”章节。
4. 在“登记册”暂停“入门导览”，到“正式版复查”“交付复审”和“认领复查”查看对已签发、已交付、已接纳业务的影响。旧版本可留档，当前操作按当前登记册核对。
5. “工作副本”可备份并重新载入同格式文件。每个浏览器来源独立保存自己的副本，值班活动可在“业务流水”查询。看到其他窗口更新提示后，刷新再继续。

## 入口

- `index.html` 与 `app/desk/main.js` 启动浏览器工作台。
- `app/desk/session.js` 提供保存草案、签发、封包、复审交付、认领及打开操作。
- `app/registry` 维护本站登记和名称候选，`app/policy` 计算允许范围及业务影响。
- `app/help`、`app/packet`、`app/history` 分别拥有三类正式记录及核对界面。
- `fixtures/workspace.json` 是可直接使用的演示副本。
