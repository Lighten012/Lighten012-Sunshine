/**
 * @file src/lighten_access.h
 * @brief Local-only desktop control and the Lighten012 v1 password credential.
 * @copyright 2026 Lighten012. SPDX-License-Identifier: GPL-3.0-only
 */
#pragma once

#include <chrono>
#include <deque>
#include <filesystem>
#include <map>
#include <mutex>
#include <optional>
#include <string>
#include <string_view>

namespace lighten {
  constexpr int iterations = 600000;  ///< PBKDF2 cost for protocol version 1.
  constexpr auto state_name = "lighten-clients.json";  ///< Kept separate from stock Sunshine.
  constexpr auto key_name = "lighten-access.json";  ///< Treat the derived key as a secret.

  /** @brief One random salt per password change. Only salt is public. */
  struct access_key {
    std::string salt;  ///< Lowercase hex, 16 bytes before encoding.
    std::string key;  ///< Lowercase hex, 32 bytes before encoding.
    ~access_key();
  };

  /** @brief Derive the v1 credential from exact UTF-8 bytes, without normalization. */
  std::optional<access_key> derive(std::string_view password, std::string_view salt);
  /** @brief Load a validated local credential. Missing or corrupt means locked. */
  std::optional<access_key> read_key(const std::filesystem::path &dir) noexcept;
  /** @brief Atomically rotate a password using a fresh salt and restricted file permissions. */
  bool rotate(const std::filesystem::path &dir, std::string_view password);
  /** @brief Handle a desktop command without initializing the capture stack or the logger. */
  int desktop_command(const std::filesystem::path &dir, std::string_view command);

  /** @brief Bounded handshake admission per LAN address, based on monotonic time. */
  class admission {
  public:
    using clock = std::chrono::steady_clock;
    /** @brief Admit at most eight fresh challenges per address per minute. */
    bool allow(const std::string &address, clock::time_point now = clock::now());

  private:
    std::mutex mutex;
    std::map<std::string, std::deque<clock::time_point>> attempts;
  };
}  // namespace lighten
