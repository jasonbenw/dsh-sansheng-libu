# 三省六部智能体接入指南

适用于能够访问 DeepSeek Harness（DSH）工具注册表的智能体。宿主负责提供登录、模型和工具授权。其他客户端可使用[本机 MCP 或模拟演示](START.md)。MCP 与专用只读进程只提供两个查询工具，下文写入工具仅限完整模式。请勿把面板接口直接暴露到公网。

## 第一次接入

1. 在独立测试环境安装本分支源码，确认宿主向调用方开放了所需工具。先只授权下面两个查询工具。
2. 调用 `sansheng_capabilities`，输入空对象 `{}`。返回接口版本、十位官员及 `readOnly`（查询）、`writes`（写入）、`humanOnly`（人工处理）清单。版本 1 描述插件支持的能力，调用方实际可用权限由宿主决定。
3. 由用户在面板创建一份模拟奏折，提供该奏折编号。调用 `sansheng_edict_status`，把下面示例中的编号换成已授权的编号。

```json
{"edictId":"edict-example"}
```

返回示例

```json
{"edictId":"edict-example","status":"queued","stage":null,"paused":false,"completed":0,"total":0,"awaitingAssistance":false,"recheck":null}
```

这里只显示进度，不会启动模型、登记成果、读取文件正文或代替用户签收。编号错误或未找到时，核对用户提供的编号，不枚举其他记录。只读不代表数据公开，宿主应按用户及工作区隔离台账。

## 如何处理结果

| 结果 | 智能体处理方式 |
|---|---|
| queued | 已入队，等待人工确认 |
| running | 报告 completed 和 total。paused 为真表示已请求暂停 |
| council | 已会商，提示用户审阅各部意见 |
| awaitingAssistance 为真 | 提示用户裁决协办，不能自动转派 |
| interrupted、stopped、failed、review | 查看面板的恢复办理、复核意见或整改入口，禁止自动重跑 |
| awaiting-approval | 等待人工签收，或登记到原项目工作包 |
| registered、acceptance | 已登记或待项目验收，尚未完成 |
| done | 已签收或已验收 |
| superseded | 已被新转办替代，停止跟踪旧编号 |

## 现有项目工具

- 按授权读取项目及工作包可用 `sansheng_project_get`、`sansheng_task_list`、`sansheng_task_get`。列表应传入已确认的项目编号。知识查询使用 `sansheng_pmi_search`。导出工具 `sansheng_task_export` 可能包含项目正文，仅向有权访问的用户展示。
- 工作包更新、交付登记、评论、风险和变更工具会写入台账。先核对项目、任务、写入内容和用户授权，再按宿主提供的参数定义调用。写入超时先读回，不盲目重试。
- 执行确认、会商、协办裁决、定向整改和最终签收保留在人工界面。不得利用项目工具伪造完成证据或绕过审批。
- 文本链路测试需要用户在界面确认。宿主模型可能外发测试语并计费。查询工具本身不会调用模型。
