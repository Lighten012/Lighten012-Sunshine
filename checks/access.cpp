/**
 * @file checks/access.cpp
 * @brief Independent regression checks for Lighten012 authentication and on-disk rotation.
 * @copyright 2026 Lighten012. SPDX-License-Identifier: GPL-3.0-only
 */
#include "../src/lighten_access.h"

#include <array>
#include <cassert>
#include <fstream>
#include <iostream>
#include <sstream>
#include <openssl/sha.h>

namespace fs = std::filesystem;
using namespace std::literals;

/** @brief Verify the two Moonlight implementations use the same 16-byte GameStream key. */
void vector_check(std::string_view password, std::string_view expected, std::string_view expected_aes) {
  const auto key = lighten::derive(password, "000102030405060708090a0b0c0d0e0f");
  assert(key && key->key == expected);
  std::string input;
  for (int i = 16; i < 32; ++i) {
    input.push_back(static_cast<char>(i));
  }
  input += key->key;
  std::array<unsigned char, 32> hash {};
  SHA256(reinterpret_cast<const unsigned char *>(input.data()), input.size(), hash.data());
  std::string actual;
  constexpr char hex[] = "0123456789abcdef";
  for (int i = 0; i < 16; ++i) {
    actual += hex[hash[i] >> 4];
    actual += hex[hash[i] & 15];
  }
  assert(actual == expected_aes);
}

/** @brief Exercise the same status path as the desktop application. */
std::string desktop_status(const fs::path &dir) {
  std::ostringstream captured;
  const auto previous = std::cout.rdbuf(captured.rdbuf());
  const auto rc = lighten::desktop_command(dir, "--lighten-status");
  std::cout.rdbuf(previous);
  assert(rc == 0);
  return captured.str();
}

/** @brief Run in a new temporary profile without touching a user configuration. */
int main() {
  vector_check("test1234", "9efd9a40117fe869dcdcc4988d14f8ed7b9049f10046f1e743987bb8ab567fc3", "cd2a00e93e030eb18fec12a60ce6e192");
  vector_check("  密码🌙 ABC ", "06d75aa6000ce930ab3c79005c5367dc4d0c5b031a16cebca7b4c43353291af8", "9762d4e566262cc76d2417eb8ef84ac1");
  const auto dir = fs::temp_directory_path() / ("lighten-test-" + std::to_string(lighten::admission::clock::now().time_since_epoch().count()));
  assert(fs::create_directory(dir));
  assert(!lighten::read_key(dir));
  assert(desktop_status(dir).contains("\"configured\":false"));
  assert(!lighten::rotate(dir, "1234567"));
  assert(!lighten::rotate(dir, std::string(129, 'a')));
  assert(!lighten::rotate(dir, "test\0test"sv));
  assert(!lighten::rotate(dir, "test\rtest"));
  assert(!lighten::rotate(dir, "test\ntest"));
  assert(!lighten::rotate(dir, "test\xfftest"));
  assert(lighten::rotate(dir, "test1234"));
  auto first = lighten::read_key(dir);
  assert(first && first->key == lighten::derive("test1234", first->salt)->key);
#ifndef _WIN32
  assert((fs::status(dir / lighten::key_name).permissions() & (fs::perms::others_all | fs::perms::group_all)) == fs::perms::none);
#endif
  std::ofstream(dir / lighten::state_name) << "{\"root\":{\"lighten_epoch\":\"" << first->salt << "\",\"named_devices\":[{\"cert\":\"x\"},{\"cert\":\"y\",\"enabled\":\"false\"}]}}";
  assert(desktop_status(dir).contains("\"clients\":1"));
  assert(!desktop_status(dir).contains(first->key));
  assert(lighten::rotate(dir, "test1234"));
  auto second = lighten::read_key(dir);
  assert(second && second->key != first->key && second->salt != first->salt);
  assert(desktop_status(dir).contains("\"clients\":0"));
  std::ofstream(dir / lighten::key_name) << "{\"v\":1";
  assert(!lighten::read_key(dir));
  fs::remove(dir / lighten::key_name);
  fs::remove(dir / lighten::state_name);
  fs::remove(dir);

  lighten::admission gate;
  const auto now = lighten::admission::clock::now();
  for (int i = 0; i < 8; i++) {
    assert(gate.allow("192.0.2.1", now));
  }
  assert(!gate.allow("192.0.2.1", now + 59s));
  assert(gate.allow("192.0.2.2", now + 59s));
  assert(gate.allow("192.0.2.1", now + 60s));
  std::cout << "Lighten012 v1 access checks passed\n";
}
