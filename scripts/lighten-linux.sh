#!/usr/bin/env bash
# Lighten012, 2026-12-12. SPDX-License-Identifier: GPL-3.0-only
# Run from the repository root. No desktop packages or system services are installed here.
set -euo pipefail
git submodule update --init --depth 1 --jobs 4 -- \
  third-party/build-deps third-party/Simple-Web-Server third-party/glad \
  third-party/lizardbyte-common third-party/libdisplaydevice \
  third-party/libvirtualhid third-party/moonlight-common-c
git -C third-party/moonlight-common-c submodule update --init --recursive --depth 1 -- enet nanors
for library in libdisplaydevice libvirtualhid; do
  git -C "third-party/$library" submodule update --init --depth 1 -- third-party/lizardbyte-common
done
cmake -S . -B cmake-build-x11 -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DSUNSHINE_SYSTEM_VULKAN_HEADERS=ON -DBUILD_TESTS=OFF -DBUILD_DOCS=OFF "$@"
cmake --build cmake-build-x11 --parallel "${JOBS:-3}" --target sunshine
