# 在 DSH 中安装和更新三省六部

**首选免加源安装。** 打开「插件 → 添加插件」，粘贴完整包名，核对来源后点「安装 → 立即启用」。

```text
dsh-sansheng-libu
```

[查看完整安装图解](../docs/START.md) · [升级已有插件](../docs/START.md#升级已有插件) · [npm 正式包](https://www.npmjs.com/package/dsh-sansheng-libu)

## 使用社区索引

需要在「发现」搜索时，请先启用「自定义插件索引」。已添加 DSH Open 或 Awesome 的用户可直接搜索「三省六部」或完整包名，核对仓库 `jasonbenw/dsh-sansheng-libu`。[查看两个社区的索引地址与操作图](../docs/START.md#通过社区发现安装)

如只想订阅本项目，可在「发现 → 添加索引源」填写下方地址，再选择「三省六部 · 官方发布」。

```text
https://raw.githubusercontent.com/jasonbenw/dsh-sansheng-libu/main/market/index.json
```

## 更新旧版

npm 安装的用户打开「插件 → 三省六部框架 → 版本信息」检查更新。社区搜索结果显示「有新版本」时也可点击进入已安装插件详情。先备份资料，等在办任务结束后再确认版本并更新。

## 常见情况

- **旧压缩包或本地链接没有更新按钮**　DSH 按安装来源决定能否检查更新。先备份原配置和业务数据，旧压缩包需在同一配置改用同名 npm 包。本地开发链接由开发目录维护，避免再安装一份。
- **只有「已安装」没有侧栏入口**　打开插件详情启用插件。请使用有效的 DSH 所有者会话，重新从宿主打开页面。
- **某个源显示加载失败**　刷新或切换索引源。不同社区的收录和审核相互独立。索引暂不可用时还可下载 [GitHub 发行附件](https://github.com/jasonbenw/dsh-sansheng-libu/releases/tag/v3.2.0)。

[查看九图功能说明](../docs/DETAIL.md) · [首次使用与资料备份](../docs/START.md)
