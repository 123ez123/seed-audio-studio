# Seed Audio Studio

在 DaVinci Resolve Studio 里给镜头配声。从电脑导入、从播放头取一个镜头，或按轨道批量抓取。生成的声音可以先试听，再按原剪点写入独立音轨。

[下载 macOS 和 Windows 安装包](https://github.com/123ez123/seed-audio-studio/releases/latest) · [界面评审与验证](docs/interface.md)

![视频配声工作区，左侧是素材和台词，右侧是可试听和回填的两条结果。截图使用示例数据。](docs/workspace.png)

## 安装与第一次使用

1. 完整解压与你系统对应的 ZIP。macOS 双击 `Install-Mac.command`，Windows 双击 `Install-Windows.cmd`。Windows 自定义安装目录请先启动 Resolve。安装器会校验文件并安装到当前用户目录。
2. 打开一个有时间线的工程，选 **工作区 → 脚本 → Seed Audio Studio**。Mac 验证使用 DaVinci Resolve Studio 21.2。更新旧版本前，请先保存需要保留的台词草稿并关闭插件窗口。
3. 可先打开右上角齿轮，运行 **本机回填测试**。右侧会出现两条 2 秒测试音。可以试听，点击向下箭头后才会往时间线写入音轨。
4. 运行云端任务，在齿轮保存有模型权限的 BytePlus 新加坡 ModelArk API Key。顶部选择任务，导入素材，点击 **生成**。按账号计费。已有结果支持单独重取下载。

## 六种任务

| 任务 | 素材与操作 |
| --- | --- |
| 台词配音 | 输入台词、人物与表演要求 |
| 参考音色 | 导入 1–6 段参考声音，在台词中用 `@audio1` 等编号指定角色 |
| 看图配音 | 导入角色图，填写想听到的台词与情绪 |
| 视频配声 | 导入 MP4/MOV 或抓取镜头，描述对白、环境声，按需加入样音 |
| 视频翻译 | 导入视频并选择目标语言，可同时保存字幕 |
| 声音拆轨 | 导入混合录音，描述想单独拿出的声音 |

导入视频只做本机检查。首次使用视频任务，需要在 **齿轮 → 视频存储** 填自己的 BytePlus TOS 私有桶名称和拥有该桶指定前缀读写权限的 AK/SK。插件使用亚太（柔佛）`ap-southeast-1`。点击生成后，程序先上传，再把有效期 4 小时的临时读取地址交给模型。源视频保存在桶的 `seed-audio-studio/` 下，可为这个前缀设置到期清理。存储和流量按供应商规则计费。模型和存储密钥由 Electron 调用操作系统加密后保存。[BytePlus 地域与端点](https://docs.byteplus.com/en/docs/tos/docs-region-and-endpoint) · [模型输入与输出](https://byteplus-sa.github.io/ComfyUI-BytePlus-ModelArk/nodes/seed-audio-1-5/)

## 时间线操作

- **抓取**　选择音轨或视频轨，再选「播放头所在片段」或「整条轨道」。勾选需要的片段后开始。抓一条可直接采用，抓多条会保存在本机供逐条选用。
- **定位**　顶栏可绑定播放头、选中片段或入出点。采用抓取结果也可以把回填位置绑定到该片段的原剪点。
- **回填**　右侧可以试听各条 WAV，点回填后会逐轨写入并校验位置。已有的回填项会核对并避免重复添加。SRT 字幕可从本次结果目录中取用。
- **中断**　上传失败时插件会说明模型尚未提交。如果在模型已收到请求后停止等待，先到控制台核对账单。下载中断可点击结果上的重取按钮。

## 开发与验证

使用 Node.js 22 或更高版本、Python 3 和桌面版 Chrome。在项目目录执行以下命令。构建后的两个 ZIP 在 `dist/`。

```sh
npm ci
npm test
npm run test:ui
python3 tests/package.py dist
```

Lua 菜单脚本调用 Resolve 提供的宿主 API。Electron 主进程处理媒体、文件选择、加密设置与网络请求。界面通过受限的预加载接口访问这些操作。测试使用模拟的云端响应。付费模型生成、账号开通和真实视频桶的读写需要用实际账号联测，Windows 上的 Resolve 窗口也需要真机验收。

项目采用 [MIT 许可](LICENSE)。第三方组件见[版权说明](THIRD_PARTY_NOTICES.md)。
