# overwatch-guide

守望先锋教学点知识库。当前只做三件事：教学点结构与存储、种子库、按局面检索并给出带来源的建议。

`/api/advice` 会读取进程环境变量 `DEEPSEEK_API_KEY` 和 `DEEPSEEK_MODEL`（缺省 `deepseek-flash`），向 `https://api.deepseek.com/chat/completions` 发一次请求。没有密钥、超时或返回无法解析时，建议改成「本次模型不可用，以下只是教学点摘录。」密钥不要写进仓库。细节见 [docs/external-model-advice.md](docs/external-model-advice.md)。

## 数据

唯一数据文件是 [shared/teaching-points.json](shared/teaching-points.json)。现在是温斯顿的 20 条种子：鲁纳塞彼 5 条、伊利奥斯 2 条（Guxue），苏拉瓦萨 5 条（Junbin 第一视角，上传者红心芭乐爽脆甜），新渣客城 4 条（Donghak 第一视角，上传者红心芭乐爽脆甜），以及 Junbin 教学录像的香巴里寺院、埃斯佩兰萨、国王大道、监测站：直布罗陀各 1 条（上传者호랑나비_）。状态都是 `pending_review`，不是已验收结论。苏拉瓦萨和新渣客城没有教学字幕，决策分析是画面复盘建议。这批教学录像有内嵌字幕，但字幕有延迟，不把单句绑到按键时刻。新渣客城初稿里的 06:33，以及这批里低血保大、目标切换、末日铁拳等暂缓片段，都没有入库。

## 接口

```bash
npm test
npm start
```

默认监听 `http://127.0.0.1:8787`。

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/api/teaching-points?hero=&map=&status=` | 按英雄、地图、状态读取 |
| GET | `/api/teaching-points/:id` | 读取一条 |
| POST | `/api/teaching-points` | 校验后写入或覆盖同一 id |
| POST | `/api/advice` | 检索种子库并返回建议、引用、缺失追问 |

建议请求示例：

```json
{
  "hero": "温斯顿",
  "map": "鲁纳塞彼",
  "situation": "机器人附近想跳进后排，大招还没好",
  "teammate_positions": "",
  "threats": "",
  "own_skill_state": "",
  "follow_up": ""
}
```

`follow_up` 为「依据是什么」时，回答改成引用列表。队友位置、对面威胁、自身技能状态缺任一项，都会在 `missing` 里追问。`pending_review` 和「版本待验证」都会写进回答，不会假装已经是当前版本的正式结论。
