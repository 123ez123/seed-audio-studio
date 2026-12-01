# 工作区界面评审

主参考采用本机 DaVinci Resolve Studio 21.2 的剪辑页。对窗口截图取样得到面板 `#28282E`、工具栏 `#212126`、深色分隔区 `#17181A`。代码保留这些中性色，另选低饱和暖色标记当前任务、键盘焦点与生成按钮。[Blackmagic Fairlight 工作区](https://www.blackmagicdesign.com/products/davinciresolve/fairlight) · [Resolve 参考手册](https://documents.blackmagicdesign.com/UserManuals/DaVinciResolveReferenceManual.pdf)

布局还参考了商业音频编辑器 iZotope RX 把编辑区域、操作历史和试听控件分区的方式。在这个插件里，素材与台词留在左边，右边固定显示本次生成的音轨，试听、回填和打开目录都跟随相应的结果。图标使用本项目绘制的线条。[iZotope RX 官方界面说明](https://help.izotope.com/docs/izotope-rx4-help.pdf#page=11)

| 审核对象 | 改动与验证位置 |
| --- | --- |
| 窗口布局、颜色与字号 | 顶栏切任务，下一栏显示时间线与定位。编辑区和结果独立滚动，生成与状态固定在底部。见 [style.css](../app/style.css) 和 [窗口结构](../app/index.html)。 |
| 七个工作区与素材入口 | 任务按下态和标题对应，切换保留各页文字与素材。高频入口直接写「导入视频」「时间线抓取」，媒体池等低频操作收在「其他取材方式」。见 [界面逻辑](../app/ui.js)。 |
| 图标与键盘 | 图标有中文名称，悬停或 Tab 聚焦可显示说明。键盘焦点有描边，弹窗支持 Escape，运行中的抓取单独提供停止。见 [提示逻辑](../app/sources.js)。 |
| 视频、配置和计费 | 主按钮按当前缺项显示「配置模型密钥」「导入视频」「配置视频存储」或「生成」。只有点生成才会上传视频。账号配置集中在齿轮。见 [主按钮](../app/ui.js)。 |
| 批量、历史与错误 | 抓取列表支持逐段勾选和逐段错误，结果保留试听、回填、重取和目录。未提交、已提交但响应未知、待重取的状态分别反馈。见 [结果区](../app/results-ui.js) 和 [云端任务](../app/jobs.cjs)。 |

可复跑的浏览器检查涵盖Seed 六种任务、ElevenLabs 电影配音、鼠标和键盘提示、视频的导入与移除、草稿切换、整轨选择、保存配置和单次提交，并检查 620 × 507、820 × 662 和 1240 × 820 的内容区是否横向溢出及主按钮能否完整显示。README 截图使用示例工程名、模拟结果、示例素材名。[界面检查脚本](../tests/ui-check.cjs)

试听控制条显示角色、音轨和版号，支持播放、暂停、静音与方向键定位。切换任务会结束旧试听。完成提示的「查看这次结果」可定位对应的工作区及版本。下载失败项可以重取。[播放器](../app/result-player.js) · [跨页交互测试](../tests/completion-ui.cjs)

签名测试的两组固定值来自 TOS Python SDK 2.9.3，对应公开的测试凭据和固定时间。测试另行模拟存储拒绝、上传取消和上传成功，核对模型提交次数。真实服务需要有权限的账号和私有桶。[存储测试](../tests/storage.test.cjs) · [BytePlus Python SDK 配置](https://docs.byteplus.com/api/docs/tos/Initializing-the-client-side-python-sdk)
