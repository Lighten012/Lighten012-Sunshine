<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import Icon from './Icon.vue'

const api = window.sunshine
const state = ref(null)
const reading = ref(false)
const saving = ref(false)
const editing = ref(false)
const password = ref('')
const confirm = ref('')
const first = ref(null)
const second = ref(null)
const reveal = ref(false)
const copied = ref('')
const error = ref('')
const message = ref('')
const invalid = ref('')
const configured = computed(() => state.value?.configured || state.value?.clients > 0)
const status = computed(() => {
  if (!state.value) return '正在检查'
  if (!state.value.available) return '服务不可用'
  return state.value.running ? '服务运行中' : '服务已停止'
})
let generation = 0
let poll
let copiedTimeout
let messageTimeout

function flash(text) {
  clearTimeout(messageTimeout)
  message.value = text
  messageTimeout = setTimeout(() => { message.value = '' }, 3000)
}

async function refresh() {
  if (reading.value || saving.value) return
  reading.value = true
  const epoch = ++generation
  try {
    const result = await api.status()
    if (generation !== epoch) return
    if (!result.available) reset()
    state.value = result
  } catch {
    if (generation === epoch) {
      reset()
      state.value = { available: false, hostname: '本机', addresses: [] }
    }
  } finally { reading.value = false }
}

async function copy(address) {
  try {
    if (await api.copyAddress(address)) {
      copied.value = address
      clearTimeout(copiedTimeout)
      copiedTimeout = setTimeout(() => { copied.value = '' }, 1800)
    } else flash('地址已变化，请重新复制')
  } catch { flash('未能复制，请手动选中地址') }
}

function reset() {
  password.value = confirm.value = error.value = invalid.value = ''
  editing.value = reveal.value = false
}

function clearError() {
  error.value = invalid.value = ''
}

async function openEditor() {
  reset()
  editing.value = true
  await nextTick()
  first.value?.focus()
}

async function save() {
  if (saving.value || !state.value?.available) return
  clearError()
  const bytes = new TextEncoder().encode(password.value).byteLength
  if (bytes < 8 || bytes > 128 || /[\0\r\n]/u.test(password.value)) {
    error.value = '请使用 8 到 128 个 UTF-8 字节，不含换行或空字符。'
    invalid.value = 'first'
    first.value?.focus()
    return
  }
  if (password.value !== confirm.value) {
    error.value = '两次输入的密码不一致，请重新确认。'
    invalid.value = 'second'
    second.value?.focus()
    return
  }
  ++generation
  saving.value = true
  let accepted = false
  try {
    const result = await api.save(password.value, editing.value)
    if (result.ok) {
      accepted = true
      reset()
      state.value = { ...state.value, configured: true, clients: 0 }
      flash(state.value.preview ? '演示完成，密码未保存' : '已保存连接密码')
    } else if (result.reason === 'confirmation') {
      accepted = true
      reset()
      flash('主机已有连接记录，请确认后修改密码')
    } else error.value = '未能保存，请检查主机服务和当前用户的写入权限。'
  } catch {
    error.value = '无法联系本机服务，请稍后重试。'
  } finally {
    saving.value = false
    if (accepted) await refresh()
  }
}

onMounted(() => {
  refresh()
  poll = setInterval(() => {
    if (!document.hidden && !editing.value && !password.value && !confirm.value) refresh()
  }, 15000)
})
onUnmounted(() => {
  clearInterval(poll)
  clearTimeout(copiedTimeout)
  clearTimeout(messageTimeout)
})
</script>

<template>
  <header class="sky">
    <div class="titlebar">
      <img class="logo" src="./sun.svg" alt="" />
      <span class="brand">Lighten012-Sunshine</span>
      <span v-if="state?.preview" class="tag">本地演示</span>
      <div class="buttons">
        <button type="button" title="最小化" aria-label="最小化" @click="api.minimize()"><Icon name="minimize" /></button>
        <button type="button" title="关闭窗口" aria-label="关闭窗口" class="close" @click="api.close()"><Icon name="close" /></button>
      </div>
    </div>
    <div class="host">
      <div class="status" :class="{ online: state?.running }" role="status">
        <i></i>{{ status }}
        <button type="button" title="刷新主机状态" aria-label="刷新主机状态" :disabled="reading || saving" @click="refresh">
          <Icon name="refresh" :class="{ spin: reading }" />
        </button>
      </div>
      <h1 :title="state?.hostname">{{ state?.hostname || '本机' }}</h1>
      <div v-if="state?.addresses?.length" class="addresses">
        <div v-for="address in state.addresses" :key="address" class="address">
          <span>{{ address }}</span>
          <button type="button" title="复制地址" :aria-label="'复制 ' + address" @click="copy(address)">
            <Icon :name="copied === address ? 'check' : 'copy'" />
          </button>
          <small role="status" v-if="copied === address">已复制</small>
        </div>
      </div>
      <p v-else-if="state" class="no-address">未检测到内网 IPv4 地址</p>
    </div>
  </header>

  <main>
    <section v-if="!state" aria-busy="true"><h2>正在读取主机状态…</h2></section>
    <section v-else-if="!state.available" class="summary">
      <Icon name="device" />
      <h2>{{ state.reason === 'missing' ? '未找到主机程序' : '无法读取主机状态' }}</h2>
      <p>{{ state.reason === 'missing' ? '请先在这台电脑上安装 Lighten012-Sunshine 主机端。' : '请确认主机与桌面程序版本匹配，并使用同一账户运行。' }}</p>
      <button class="primary" type="button" :disabled="reading" @click="refresh">{{ reading ? '正在检查…' : '重新检查' }}</button>
    </section>
    <section v-else-if="configured && !editing" class="summary">
      <Icon name="shield" />
      <h2>已设置连接密码</h2>
      <p v-if="state.preview">本次演示不会保存密码，也不会更改主机配置。</p>
      <p v-else-if="state.running">在同一内网的 Lighten012-Moonlight 中选择这台主机，首次连接时输入密码即可。</p>
      <p v-else>启动 Sunshine 后台服务后，客户端即可使用该密码连接。</p>
      <button type="button" class="secondary" @click="openEditor">修改连接密码</button>
    </section>
    <form v-else @submit.prevent="save" @keydown.esc="!saving && reset()" novalidate>
      <h2>{{ editing ? '修改连接密码' : '设置连接密码' }}</h2>
      <p v-if="editing" class="warning">保存后将移除已授权的设备，下次连接时需输入新密码。</p>
      <p v-else-if="state.preview">仅用于预览交互，不会连接主机。请使用测试密码。</p>
      <p v-else>首次从 Lighten012-Moonlight 连接这台主机时，输入此密码。</p>
      <label for="password">{{ editing ? '新密码' : '连接密码' }}</label>
      <div class="field">
        <input id="password" ref="first" v-model="password" :type="reveal ? 'text' : 'password'" autocomplete="new-password" placeholder="输入 8 至 128 个字节" :disabled="saving" :aria-invalid="invalid === 'first'" aria-describedby="error" @input="clearError" required />
        <button type="button" :aria-label="reveal ? '隐藏密码' : '显示密码'" :aria-pressed="reveal" @click="reveal = !reveal">
          <Icon :name="reveal ? 'hidden' : 'visible'" />
        </button>
      </div>
      <label for="confirm">确认密码</label>
      <div class="field">
        <input id="confirm" ref="second" v-model="confirm" type="password" autocomplete="new-password" placeholder="再次输入密码" :disabled="saving" :aria-invalid="invalid === 'second'" aria-describedby="error" @input="clearError" required />
      </div>
      <span id="error" role="alert">{{ error }}</span>
      <div class="actions">
        <button v-if="editing" type="button" class="secondary" :disabled="saving" @click="reset">取消</button>
        <button class="primary" type="submit" :disabled="saving">
          <Icon name="lock" /> {{ saving ? '保存中…' : editing ? '确认修改' : '保存密码' }}
        </button>
      </div>
    </form>
  </main>
  <footer>
    <span><Icon name="device" />已授权设备 <strong>{{ state?.clients ?? '—' }}</strong></span>
    <span role="status" class="notice">{{ message }}</span>
  </footer>
</template>
