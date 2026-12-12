#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Debian 13 amd64. Build the host with -DCMAKE_INSTALL_PREFIX=/usr
# -DSUNSHINE_ASSETS_DIR=share/lighten012-sunshine, and build the Electron unpacked directory first.
set -euo pipefail
test "$(dpkg --print-architecture)" = amd64
test -x cmake-build-x11/sunshine
test -x desktop/release/linux-unpacked/lighten012-sunshine-desktop
stage=$(mktemp -d -p "$PWD/cmake-build-x11" debian.XXXXXXXX)
out="$PWD/cmake-build-x11/lighten012-sunshine_0.1.0~preview1_amd64.deb"
root="$stage/root"
lib="$root/usr/lib/lighten012-sunshine"
share="$root/usr/share/lighten012-sunshine"
mkdir -p "$lib" "$share" "$root/DEBIAN" "$stage/debian" "$root/usr/lib/systemd/user" \
    "$root/usr/share/doc/lighten012-sunshine" "$root/usr/share/applications"
install -m755 cmake-build-x11/sunshine "$lib/sunshine"
cp -a desktop/release/linux-unpacked "$lib/desktop"
cp -a src_assets/linux/assets/. "$share/"
cp src_assets/common/assets/*.png desktop/build/icon.png "$share/"
cp LICENSE NOTICE README.md PROTOCOL.md "$root/usr/share/doc/lighten012-sunshine/"
cp LICENSE "$root/usr/share/doc/lighten012-sunshine/copyright"
cat >"$root/usr/share/applications/lighten012-sunshine.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=Lighten012-Sunshine
Exec=/usr/lib/lighten012-sunshine/desktop/lighten012-sunshine-desktop
Icon=/usr/share/lighten012-sunshine/icon.png
Categories=Network;RemoteAccess;
Terminal=false
EOF
cat >"$root/usr/lib/systemd/user/lighten012-sunshine.service" <<'EOF'
[Unit]
Description=Lighten012-Sunshine X11 streaming host
After=graphical-session.target
PartOf=graphical-session.target

[Service]
ExecStart=/usr/lib/lighten012-sunshine/sunshine
Restart=on-failure
RestartSec=5s

[Install]
WantedBy=graphical-session.target
EOF
cat >"$stage/debian/control" <<'EOF'
Source: lighten012-sunshine
Section: net
Priority: optional
Maintainer: Lighten012 <177897886+Lighten012@users.noreply.github.com>

Package: lighten012-sunshine
Architecture: amd64
Description: Lighten012 streaming host
EOF
deps=$(cd "$stage" && dpkg-shlibdeps -O -e"$lib/sunshine" | sed -n 's/^shlibs:Depends=//p')
test -n "$deps"
cat >"$root/DEBIAN/control" <<EOF
Package: lighten012-sunshine
Version: 0.1.0~preview1
Section: net
Priority: optional
Architecture: amd64
Maintainer: Lighten012 <177897886+Lighten012@users.noreply.github.com>
Homepage: https://github.com/Lighten012/Lighten012-Sunshine
Depends: $deps, libegl1, libgbm1, libgl1, libpulse0, libva2, libva-drm2, libva-x11-2, libvulkan1, libx11-6, libxfixes3, libxrandr2, libxtst6, libxcb-shm0, libxcb-xfixes0, libgtk-3-0t64, libnss3, libasound2t64, libxss1, libnotify4, libdrm2
Description: Lighten012-Sunshine desktop and X11 LAN streaming host
 Includes the Electron control panel and a per-user service.
EOF
dpkg-deb --root-owner-group -Zgzip -z5 --build "$root" "$out"
dpkg-deb --info "$out"
