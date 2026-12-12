# Lighten012-Sunshine

面向可信局域网的串流主机，支持 Windows 和 Debian X11。打开 Electron + Vue 桌面控制台设置密码，接着在 [Lighten012-Moonlight](https://github.com/Lighten012/Lighten012-Moonlight) 输入密码。首次连接无需在主机上填写 PIN，后续使用设备证书重连。

<img src="desktop/docs/preview.png" width="400" alt="桌面控制台的密码设置演示">

## 首次使用

1. 启动本项目的 `sunshine` 后台程序。不要与原版共用程序目录或监听端口。
2. 打开桌面控制台，输入并确认主机密码。暂时只提供密码设置和主机状态。关闭窗口后，后台可以继续串流。
3. 在 Windows 或 Android 客户端选择此主机或添加其内网地址，输入主机密码并选择 Desktop。忘记密码可在主机上重新设置。改密会断开现有串流，所有设备都需要重新授权。

目前为开发预览。Debian 需要已登录的 X11 桌面，支持独立虚拟 X 屏幕，按 SDR 使用。可选 KDE Plasma X11 等原生 X11 会话，不支持 Wayland、XWayland 桌面或 Linux HDR。Windows 沿用原生采集链路。无头部署需提前配置好显示、输入与 GPU 权限，本程序不会安装 VNC 或新建显示器。

## 连接范围

原网页管理服务器和主机 PIN 审批入口已移除。保留串流协议所需的 HTTP 发现和双向 TLS 服务。新设备需要配套客户端。请使用长且独立的随机密码，避免公网端口转发。握手记录可用于离线猜测。详见 [认证协议与限制](PROTOCOL.md)。

## 从源码构建

```sh
git clone https://github.com/Lighten012/Lighten012-Sunshine.git
cd Lighten012-Sunshine
```

### Debian 13 x64

本项目的 Debian 预览包同时包含串流主机和控制台，安装到独立目录，不会自动停用原有服务。确保原版没有占用端口。在已登录的 X11 桌面中，执行 `systemctl --user daemon-reload` 和 `systemctl --user start lighten012-sunshine`，再从应用菜单打开 Lighten012-Sunshine。无用户级 systemd 的容器可以在该 X11 会话直接运行 `/usr/lib/lighten012-sunshine/sunshine`。程序不会修改宿主机的设备权限。

以下步骤在新的构建环境中执行。脚本只拉取编译所需的子模块。首次构建需联网获取固定版本的上游依赖。安装前请检查已有的 Sunshine 服务和路径。

```sh
sudo apt-get update
sudo xargs -a checks/debian-packages.txt apt-get install --no-install-recommends -y
bash scripts/lighten-linux.sh
cmake-build-x11/sunshine --lighten-status
sudo cmake --install cmake-build-x11
```

以桌面用户身份启动后台，确保它和控制台使用相同的 XDG 配置目录，默认是 `~/.config/lighten012-sunshine`。AMD 核显硬编依赖可用的 VA-API 驱动和渲染设备。容器中还需正确映射和授权输入设备。桌面程序单独打包，见 [控制台说明](desktop/README.md)。

如需自行生成合并的 Debian 包，使用 [Debian 构建任务](.github/workflows/lighten.yml) 中的安装前缀和资源路径，然后运行 [打包脚本](scripts/package-debian.sh)。该任务在 Xvfb 虚拟屏幕上运行认证测试，使用软件编码，无法衡量物理显卡的性能。

### Windows x64

在 MSYS2 UCRT64 下安装 GCC、CMake、Ninja、Boost、OpenSSL、curl、nlohmann-json、Opus、miniupnpc、MinHook、oneVPL、pkgconf 和 Git。使用系统 Boost 时需要 1.89 或更新版本。默认不构建旧版安装器，以下步骤生成便携主机。

```sh
git submodule update --init --depth 1 --jobs 4 -- third-party/build-deps third-party/Simple-Web-Server third-party/ViGEmClient third-party/libdisplaydevice third-party/libvirtualhid third-party/lizardbyte-common third-party/moonlight-common-c third-party/nvapi
git -C third-party/moonlight-common-c submodule update --init --recursive --depth 1 -- enet nanors
git -C third-party/libdisplaydevice submodule update --init --depth 1 -- third-party/lizardbyte-common
git -C third-party/libvirtualhid submodule update --init --depth 1 -- third-party/lizardbyte-common
cmake -S . -B cmake-build-windows -G Ninja -DCMAKE_BUILD_TYPE=Release -DLIGHTEN_SYSTEM_BOOST=ON
cmake --build cmake-build-windows --parallel 4 --target sunshine
```

将 `sunshine.exe`、`assets`、所需运行库放入单独的当前用户可写目录。在 `desktop` 内使用 Node.js 24，执行 `npm ci` 和 `npm run pack:win`。把 `desktop/release/win-unpacked` 作为主机目录下的 `desktop` 文件夹，运行 `desktop/Lighten012-Sunshine.exe`。请勿分享使用过的 `config` 目录。

也可在完成上述两个构建后，从仓库根目录用 PowerShell 执行 `./scripts/portable-windows.ps1`。脚本从构建目录复制运行文件，生成独立的 ZIP，不会打包开发机上的主机配置。解压后双击 `Lighten012-Sunshine.cmd` 即可启动后台和桌面控制台。后台已启动时，直接打开 `desktop/Lighten012-Sunshine.exe`。关闭控制台不影响后台，在后台控制台按 Ctrl+C 可停止服务。

### 测试

```sh
g++ -std=c++23 checks/access.cpp src/lighten_access.cpp -lcrypto -o check-access
./check-access
cd desktop
npm ci
npm test
npm run test:ui
```

Windows 编译测试时加上 `-ladvapi32`。窗口测试需要图形会话，纯界面预览使用 `npm run preview`，不会写入主机配置。

完整 Windows 认证测试需要 OpenSSL 命令行、Node.js 22 或更新版本和可用的图形桌面。执行 `node checks/loopback.mjs <解压后的主机目录>`。测试在临时目录启动实际主机，仅绑定本机回环地址。它验证默认锁定、错误密码、立即重试、双向 TLS、重启后重连及改密撤销，不采集串流画面。可用 `OPENSSL_BIN` 指定 OpenSSL 路径。

## 来源与许可

基于 [Sunshine v2026.914.233613](https://github.com/SunshineStream/Sunshine/tree/63d35f702ee9e362e43263742981836ec0710384)。Lighten012 于 2026-12-12 修改了管理界面、认证与设备撤销、启动入口、编译选项及测试。此衍生项目独立维护，沿用 [GNU GPL v3](LICENSE) 和 [上游声明](NOTICE)。第三方代码、素材和商标遵循各自条款。[原版说明](UPSTREAM.md) 和上游历史文档仅作参考，本分支按本页构建。
