# ElevenLabs 电影配音开发计划与验收

## 从一句台词到达芬奇

1. 在现有深灰工作区增加「电影配音」入口。视觉顺序为选角色、写台词、给局部加表演提示、生成、试听、回填。设置用折叠区域管理密钥和角色。每个角色保存中文名、Voice ID、一个辨识图标。
2. 把 ElevenLabs 已发布的 Audio Tags 按中文用途组织。让剪辑师在光标处点击插入标签，用标签在同一句台词里切换细微表演。常用标签放在台词旁，完整目录支持搜索。使用表情帮助找标签，显示中文释义，并保留能编辑的实际标签。
3. 默认 Eleven v4，提供 v3 以复用既有声音。v4 提供稳定性和相似度；v3 提供三个稳定性档位。每个标签的实际强弱由台词、声音和模型共同决定。历史保存这次录音的台词和参数，便于重录和对听。
4. 主进程用自己的密钥调用官方 Create speech。生成一次只提交一个请求，每次保留一版声音。请求被拒、用户停止等待、返回文件异常分别反馈。使用 24 kHz 单声道 PCM 写成 WAV。根据响应头记录服务报告的字符用量；费用需按账号套餐核对。
5. 点回填时即时获取当前工程、时间线和播放头。在未锁且启用的全空兼容音轨写入，有需要再建轨。写后读回起始帧和轨道。允许在另一剪点再次使用同一个 take，同一剪点的重复点击会核对已有结果。
6. 验收按顺序检查模拟接口、中文编辑与键盘、角色持久化、真实云端短句、隔离的 Resolve 测试时间线。记录 WAV 格式、起点、轨道和重复点击结果；同时打包 macOS 与 Windows 安装器。

## 一手资料

- [ElevenLabs 文本转语音产品说明](https://elevenlabs.io/docs/eleven-creative/playground/text-to-speech)
- [官方 Audio Tags 及使用示例](https://elevenlabs.io/blog/elevenlabs-audio-tags-list)
- [官方发音与表演指导](https://elevenlabs.io/docs/overview/capabilities/text-to-speech/best-practices)
- [Create speech API](https://elevenlabs.io/docs/api-reference/text-to-speech/convert)
- Blackmagic 随 Resolve Studio 提供的 Developer/Scripting/README 与 DaVinciResolveScript.pyi。时间线接口包括 GetCurrentTimecode、GetItemListInTrack、GetTrackSubType、GetIsTrackLocked 和 GetIsTrackEnabled；写入用 MediaPool.AppendToTimeline 的 recordFrame 与 trackIndex。

## 本次实际验收

![电影配音页，示例台词与表演参数](eleven-workspace.png)

2026 年 12 月 1 日在 macOS 的 Resolve Studio 21.2 实测。用用户指定的角色，从插件的生成按钮向 Eleven v4 提交一条含耳语、叹气两个标签的中文台词，获得 3.68 秒的 24 kHz、16 位单声道 WAV。响应头返回 12 个计费字符，插件内播放器已实际播放。个人声音 ID、凭据和录音保存在用户本机。

独立测试时间线每秒 24 帧，起初 A1 有参考音，A2 为空。生成后把播放头移到第 24 帧，第一次回填得到 A2 上第 24–112 帧的片段（右端为结束边界）。在同一剪点再点回填，A2 仍只有一条。移到第 36 帧后再次使用同一版声音，插件新建 A3，得到第 36–124 帧的片段。A1 上的参考音保留，宿主读回的播放头仍在第 36 帧。

30 个本地自动化用例及两组浏览器交互检查已通过。此版 Windows 安装包已构建并核对包内校验值，Windows 版 Resolve 内实际试听和回填仍待真机验证。
