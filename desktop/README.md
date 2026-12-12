# Lighten012-Sunshine 桌面控制台

用本机的桌面程序设置串流连接密码，查看主机地址、后台服务状态和已授权设备数。关闭控制台不会停止后台服务。窗口不提供其他 Sunshine 设置。

<img src="docs/preview.png" alt="Windows 演示窗口，显示主机状态和首次密码设置表单" width="440">

## 使用

1. 启动本项目构建的 Sunshine 后台程序。控制台和后台程序应以同一主机用户运行，使用同一套配置文件。
2. 打开控制台，两次输入相同的密码，选择“保存密码”。密码按 UTF-8 计为 8 到 128 字节，原样保留前后空格。建议使用独立的长随机密码。
3. 在同一局域网内的 Lighten012-Moonlight 选择主机，或者复制对应网卡的地址手动添加。首次连接时在客户端输入密码。
4. 修改密码会撤销已有设备的授权。设备再次连接时需要输入新密码。控制台不会显示旧密码，忘记时可直接在主机上重设。

服务状态优先采用后台返回值。后台未返回状态时，控制台探测本机回环地址的 TCP 47989 端口。端口可达只表示服务正在监听，无法判断桌面采集、编码和远端网络是否正常。主机卡片显示本机检测到的内网 IPv4 地址。多网卡主机请选择客户端能访问的地址。

## 开发与预览

在本目录使用 Node.js 24 和 npm。生产构建不依赖开发服务器。预览使用演示地址和进程内的临时状态，不读取主机密码或启动 Sunshine。关闭窗口即清空演示状态。

```sh
npm ci
npm test
npm run test:ui
npm run preview
```

单元测试覆盖密码校验、主机选择、输出解析和设备授权的变更确认。`npm run test:ui` 在独立临时目录中打开真实 Electron 窗口，依次检查密码长度、两次输入不一致、显隐、首次保存、取消和确认修改。运行这项测试需要可用的图形桌面。Debian 使用 X11 会话，也可以在安装 Xvfb 后运行 `xvfb-run -a npm run test:ui`。

开发时可通过环境变量 `LIGHTEN_SUNSHINE_BIN` 指向自行构建的受信任主机程序的绝对路径，然后运行 `npm start`。打包版本忽略此变量和演示开关。界面文案使用简体中文，Linux 需有中文字体。

## 打包

| 平台 | 在对应平台执行 | 部署方式 |
| --- | --- | --- |
| Windows x64 | `npm run pack:win` | 将 `release/win-unpacked` 的整目录作为主机程序安装目录内的 `desktop` 文件夹，运行其中的 `Lighten012-Sunshine.exe`。 |
| Debian x64 | `npm run pack:deb` | 安装 `release` 下的控制台 deb 包，再通过应用菜单打开。 |

控制台的包只包含界面。Windows 在自身目录及其父目录依次查找 `sunshine.exe`。Linux 优先使用合并包的 `/usr/lib/lighten012-sunshine/sunshine`，然后依次查找 `/usr/local/bin/sunshine` 和 `/usr/bin/sunshine`。将主机程序和控制台安装在其他普通用户无法替换二进制文件的目录。避免与其他 Sunshine 版本共用这些路径。

Windows 需要当前用户对 `sunshine.exe` 同级的 `config` 文件夹拥有写入权限。Debian 使用 `$XDG_CONFIG_HOME/lighten012-sunshine`，默认位于 `~/.config/lighten012-sunshine`。主机保存的 `lighten-access.json` 包含可用于认证的派生密钥，应像密码一样妥善保管。

## 本机接口

- `sunshine --lighten-status` 输出一行 `LIGHTEN012 {"configured":true,"clients":2}`。
- `sunshine --lighten-password` 接收标准输入中的单行 UTF-8 密码，以换行结束。成功后输出一行 `LIGHTEN012 {"ok":true}`。
- 子进程直接启动，不通过 shell。控制台在写入前先确认主机识别本项目的状态接口。密码不进入 URL、命令行参数、配置文件或控制台日志。
- 界面从应用包内加载。预加载脚本仅提供状态查询、密码保存、本机地址复制和窗口控制。渲染进程没有 Node.js 权限，禁止外部导航与网络请求。

控制台代码沿用仓库的 [GPL-3.0 许可证](../LICENSE)。
