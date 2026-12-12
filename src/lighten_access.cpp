/**
 * @file src/lighten_access.cpp
 * @brief Local password control. No HTTP API, password arguments or plaintext files.
 * @copyright 2026 Lighten012. SPDX-License-Identifier: GPL-3.0-only
 */
#include "lighten_access.h"

#include <algorithm>
#include <array>
#include <fstream>
#include <iostream>
#include <system_error>

#include <nlohmann/json.hpp>
#include <openssl/crypto.h>
#include <openssl/evp.h>
#include <openssl/rand.h>

#ifdef _WIN32
  #include <windows.h>
  #include <sddl.h>
  #include <fcntl.h>
  #include <io.h>
#else
  #include <fcntl.h>
  #include <unistd.h>
#endif

namespace lighten {
  namespace fs = std::filesystem;
  using json = nlohmann::json;
  namespace {
    constexpr std::string_view digits = "0123456789abcdef";

    /** @brief Encode a fixed number of bytes in wire order. */
    template<size_t N>
    std::string hex(const std::array<unsigned char, N> &bytes) {
      std::string out;
      out.reserve(2 * N);
      for (auto b : bytes) {
        out += digits[b >> 4];
        out += digits[b & 15];
      }
      return out;
    }

    /** @brief Reject unexpected encodings before consuming local key material. */
    bool valid_hex(std::string_view s, size_t bytes) {
      return s.size() == bytes * 2 && s.find_first_not_of(digits) == s.npos;
    }

    /** @brief Write in the destination directory and publish only a complete file. */
    bool publish(const fs::path &dst, const std::string &data) {
      std::array<unsigned char, 12> nonce {};
      if (RAND_bytes(nonce.data(), nonce.size()) != 1) {
        return false;
      }
      const auto tmp = dst.parent_path() / (".access-" + hex(nonce));
#ifdef _WIN32
      PSECURITY_DESCRIPTOR sd = nullptr;
      if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(
            L"D:P(A;;FA;;;OW)(A;;FA;;;SY)(A;;FA;;;BA)", SDDL_REVISION_1, &sd, nullptr)) {
        return false;
      }
      SECURITY_ATTRIBUTES sa {sizeof(sa), sd, FALSE};
      auto file = CreateFileW(tmp.c_str(), GENERIC_WRITE, 0, &sa, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr);
      LocalFree(sd);
      if (file == INVALID_HANDLE_VALUE) {
        return false;
      }
      DWORD count = 0;
      bool ok = WriteFile(file, data.data(), static_cast<DWORD>(data.size()), &count, nullptr) &&
                count == data.size() && FlushFileBuffers(file);
      ok = CloseHandle(file) && ok;
      if (ok && MoveFileExW(tmp.c_str(), dst.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
        return true;
      }
#else
      int file = open(tmp.c_str(), O_CREAT | O_WRONLY | O_EXCL | O_CLOEXEC | O_NOFOLLOW, 0600);
      if (file < 0) {
        return false;
      }
      bool ok = write(file, data.data(), data.size()) == static_cast<ssize_t>(data.size()) && fsync(file) == 0;
      ok = close(file) == 0 && ok;
      if (ok && rename(tmp.c_str(), dst.c_str()) == 0) {
        return true;
      }
#endif
      std::error_code ignored;
      fs::remove(tmp, ignored);
      return false;
    }

    /** @brief Only count devices authorized during this password generation. */
    size_t device_count(const fs::path &dir, const std::string &salt) {
      std::ifstream file(dir / state_name);
      if (!file) {
        return 0;
      }
      const auto saved = json::parse(file, nullptr, false);
      if (!saved.is_object() || !saved.contains("root") || !saved.at("root").is_object()) {
        return 0;
      }
      const auto &root = saved.at("root");
      if (!root.contains("lighten_epoch") || root.at("lighten_epoch") != salt ||
          !root.contains("named_devices") || !root.at("named_devices").is_array()) {
        return 0;
      }
      size_t count = 0;
      for (const auto &entry : root.at("named_devices")) {
        if (entry.is_object() && entry.contains("cert") && (!entry.contains("enabled") ||
            entry.at("enabled") == "true" || entry.at("enabled") == true)) {
          ++count;
        }
      }
      return count;
    }
  }  // namespace

  access_key::~access_key() {
    OPENSSL_cleanse(key.data(), key.size());
  }

  std::optional<access_key> derive(std::string_view password, std::string_view salt) {
    if (password.size() < 8 || password.size() > 128 ||
        password.find_first_of("\r\n\0", 0, 3) != password.npos || !valid_hex(salt, 16)) {
      return std::nullopt;
    }
    // nlohmann's strict encoder also rejects invalid UTF-8 sequences.
    try {
      (void) json(std::string(password)).dump();
    } catch (const json::exception &) {
      return std::nullopt;
    }
    std::array<unsigned char, 16> raw {};
    for (size_t i = 0; i < raw.size(); ++i) {
      raw[i] = static_cast<unsigned char>(digits.find(salt[2 * i]) * 16 + digits.find(salt[2 * i + 1]));
    }
    std::array<unsigned char, 32> bytes {};
    if (PKCS5_PBKDF2_HMAC(password.data(), static_cast<int>(password.size()), raw.data(), raw.size(),
                          iterations, EVP_sha256(), bytes.size(), bytes.data()) != 1) {
      return std::nullopt;
    }
    access_key result {std::string(salt), hex(bytes)};
    OPENSSL_cleanse(bytes.data(), bytes.size());
    return result;
  }

  std::optional<access_key> read_key(const fs::path &dir) noexcept {
    try {
      const auto path = dir / key_name;
      if (!fs::is_regular_file(fs::symlink_status(path)) || fs::file_size(path) > 512) {
        return std::nullopt;
      }
#ifndef _WIN32
      if ((fs::status(path).permissions() & (fs::perms::group_all | fs::perms::others_all)) != fs::perms::none) {
        return std::nullopt;
      }
#endif
      std::ifstream file(path, std::ios::binary);
      const auto obj = json::parse(file);
      if (obj.at("v") != 1) {
        return std::nullopt;
      }
      access_key item {obj.at("salt").get<std::string>(), obj.at("key").get<std::string>()};
      if (valid_hex(item.salt, 16) && valid_hex(item.key, 32)) {
        return item;
      }
    } catch (const std::exception &) {
      // Never log a parser error containing material from a credential file.
    }
    return std::nullopt;
  }

  bool rotate(const fs::path &dir, std::string_view password) {
    std::array<unsigned char, 16> salt {};
    if (RAND_bytes(salt.data(), salt.size()) != 1) {
      return false;
    }
    const auto next = derive(password, hex(salt));
    if (!next) {
      return false;
    }
    std::error_code err;
    fs::create_directories(dir, err);
    if (err) {
      return false;
    }
    return publish(dir / key_name, json {{"v", 1}, {"salt", next->salt}, {"key", next->key}}.dump());
  }

  int desktop_command(const fs::path &dir, std::string_view command) {
    if (command == "--lighten-status") {
      const auto key = read_key(dir);
      std::cout << "LIGHTEN012 " << json {{"configured", bool(key)}, {"clients", key ? device_count(dir, key->salt) : 0}}.dump() << '\n';
      return 0;
    }
    if (command != "--lighten-password") {
      return 2;
    }
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
#endif
    std::array<char, 131> input {};
    std::cin.getline(input.data(), input.size());
    auto size = std::cin.gcount();
    if (!std::cin.eof() && size > 0) {
      --size;  // The LF delimiter counts towards gcount().
    }
    if (size > 0 && input[size - 1] == '\r') {
      --size;
    }
    const bool ok = !std::cin.fail() && rotate(dir, std::string_view(input.data(), static_cast<size_t>(size)));
    OPENSSL_cleanse(input.data(), input.size());
    std::cout << "LIGHTEN012 " << json {{"ok", ok}}.dump() << '\n';
    return ok ? 0 : 1;
  }

  bool admission::allow(const std::string &address, clock::time_point now) {
    std::lock_guard lock(mutex);
    for (auto it = attempts.begin(); it != attempts.end();) {
      auto &pending = it->second;
      while (!pending.empty() && now - pending.front() >= std::chrono::minutes(1)) {
        pending.pop_front();
      }
      if (pending.empty()) {
        it = attempts.erase(it);
      } else {
        ++it;
      }
    }
    if (attempts.size() >= 256 && !attempts.contains(address)) {
      return false;
    }
    auto &pending = attempts[address];
    if (pending.size() >= 8) {
      return false;
    }
    pending.push_back(now);
    return true;
  }
}  // namespace lighten
