<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { Hide, Lock, User, View } from "@element-plus/icons-vue";
import { ElMessage } from "element-plus";

import { appUrl } from "../app-path";

type LoginChallenge = {
  loginPageUrl: string;
  smsAvailable: boolean;
  maskedPhone: string;
  expiresAt: number;
};

const form = reactive({ account: "", password: "" });
const loading = ref(false);
const showPassword = ref(false);
const challenge = ref<LoginChallenge | null>(null);
const smsCode = ref("");
const smsSent = ref(false);
const smsLoading = ref(false);
const statusText = ref("请在新打开的页面完成微信验证。");
let pollTimer: ReturnType<typeof setInterval> | undefined;
let polling = false;

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = undefined;
}

async function postChallenge(path: string, body: Record<string, string> = {}) {
  const response = await fetch(appUrl(`/api/login/challenge/${path}`), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || "验证失败，请重试") as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return payload;
}

function finishIfAuthorized(payload: { ok?: boolean; status?: string }) {
  if (payload.ok) {
    stopPolling();
    window.location.replace(appUrl("/groupbuy"));
    return true;
  }
  if (payload.status === "need_bind") statusText.value = "请在微信验证页面完成账号绑定。";
  return false;
}

async function poll() {
  if (!challenge.value || polling || smsLoading.value || document.visibilityState === "hidden") return;
  polling = true;
  try {
    finishIfAuthorized(await postChallenge("poll"));
  } catch (error) {
    if ((error as { status?: number }).status === 401 || (error as { status?: number }).status === 410) {
      stopPolling();
      challenge.value = null;
    }
    ElMessage.error(error instanceof Error ? error.message : "微信验证失败");
  } finally {
    polling = false;
  }
}

function beginChallenge(payload: LoginChallenge) {
  challenge.value = payload;
  smsSent.value = false;
  smsCode.value = "";
  statusText.value = "请在新打开的页面完成微信验证。";
  stopPolling();
  pollTimer = setInterval(() => void poll(), 2000);
}

async function submit() {
  if (!form.account.trim() || !form.password) {
    ElMessage.warning("请输入账号和密码");
    return;
  }

  loading.value = true;
  stopPolling();
  try {
    const response = await fetch(appUrl("/api/login"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ account: form.account.trim(), password: form.password })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "登录失败");
    if (response.status === 202) beginChallenge(payload);
    else finishIfAuthorized(payload);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "登录失败");
  } finally {
    form.password = "";
    loading.value = false;
  }
}

async function sendSms() {
  smsLoading.value = true;
  try {
    const payload = await postChallenge("sms/send");
    if (!payload.sent) throw new Error("短信发送失败，请重试");
    smsSent.value = true;
    statusText.value = `验证码已发送至 ${payload.maskedPhone || challenge.value?.maskedPhone || "绑定手机"}。`;
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "短信发送失败");
  } finally {
    smsLoading.value = false;
  }
}

async function verifySms() {
  if (!/^\d{4}$/.test(smsCode.value)) {
    ElMessage.warning("请输入 4 位短信验证码");
    return;
  }
  smsLoading.value = true;
  try {
    finishIfAuthorized(await postChallenge("sms/verify", { code: smsCode.value }));
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "短信验证失败");
  } finally {
    smsLoading.value = false;
  }
}

async function restartLogin() {
  stopPolling();
  smsLoading.value = true;
  try {
    await postChallenge("cancel");
  } catch {
    // The old challenge may already have expired.
  } finally {
    smsLoading.value = false;
    smsCode.value = "";
    challenge.value = null;
  }
}

function onVisible() {
  if (document.visibilityState === "visible") void poll();
}

onMounted(async () => {
  document.addEventListener("visibilitychange", onVisible);
  try {
    const response = await fetch(appUrl("/api/login/challenge"), { cache: "no-store" });
    if (response.ok) {
      const saved = await response.json();
      if (!loading.value && !challenge.value) beginChallenge(saved);
    }
  } catch {
    // A new login can always create another verification session.
  }
});
onBeforeUnmount(() => {
  stopPolling();
  document.removeEventListener("visibilitychange", onVisible);
});

function forgotPassword() {
  ElMessage.info("请联系系统管理员重置密码");
}
</script>

<template>
  <main class="login-page">
    <section class="login-card" aria-labelledby="login-heading">
      <div class="promo-art" aria-label="恒奕美源，让运营效率倍增，让业绩增长可见">
        <img :src="appUrl('/assets/login-reference.png')" alt="" aria-hidden="true" />
      </div>

      <div class="form-panel">
        <div class="qr-corner" aria-hidden="true">
          <div class="qr-slice">
            <img :src="appUrl('/assets/login-reference.png')" alt="" />
          </div>
        </div>

        <form class="login-form" @submit.prevent="submit">
          <h1 id="login-heading">{{ challenge ? "安全验证" : "MG 账号登录" }}</h1>

          <div v-if="challenge" class="verification-step">
            <p>{{ statusText }}</p>
            <a class="verify-link" :href="challenge.loginPageUrl" target="_blank" rel="noopener noreferrer">打开微信验证页面</a>
            <p class="verify-hint">在微信内打开链接可直接验证；验证完成后此页会自动登录。</p>
            <template v-if="challenge.smsAvailable">
              <button class="sms-send" type="button" :disabled="smsLoading" @click="sendSms">
                {{ smsSent ? "重新发送短信验证码" : `发送短信验证码到 ${challenge.maskedPhone || '绑定手机'}` }}
              </button>
              <div v-if="smsSent" class="sms-input">
                <input v-model="smsCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="4" placeholder="4 位短信验证码" />
                <button type="button" :disabled="smsLoading" @click="verifySms">验证并登录</button>
              </div>
            </template>
            <button class="restart-link" type="button" @click="restartLogin">返回账号登录</button>
          </div>

          <template v-else>

          <label class="field">
            <span class="sr-only">登录账号</span>
            <User class="field-icon" aria-hidden="true" />
            <span class="field-divider" aria-hidden="true"></span>
            <input
              v-model="form.account"
              name="account"
              autocomplete="username"
              placeholder="请输入 MG 账号或手机号"
              type="text"
            />
          </label>

          <label class="field password-field">
            <span class="sr-only">密码</span>
            <Lock class="field-icon" aria-hidden="true" />
            <span class="field-divider" aria-hidden="true"></span>
            <input
              v-model="form.password"
              name="password"
              autocomplete="current-password"
              placeholder="请输入密码"
              :type="showPassword ? 'text' : 'password'"
            />
            <button
              class="password-toggle"
              type="button"
              :aria-label="showPassword ? '隐藏密码' : '显示密码'"
              @click="showPassword = !showPassword"
            >
              <Hide v-if="showPassword" />
              <View v-else />
            </button>
          </label>

          <div class="form-options">
            <button class="forgot-link" type="button" @click="forgotPassword">忘记密码?</button>
          </div>

          <button class="submit-button" type="submit" :disabled="loading">
            {{ loading ? "登录中..." : "登 录" }}
          </button>
          </template>
        </form>
      </div>
    </section>

    <p class="sponsor-note">该产品非伊智通用收费产品，来源敏姐友情赞助。</p>

    <button class="assistant-avatar" type="button" aria-label="在线客服">
      <span aria-hidden="true">👩🏻‍💼</span>
    </button>
  </main>
</template>

<style scoped>
.login-page {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  min-height: 100dvh;
  padding: clamp(40px, 6vh, 72px) clamp(32px, 6vw, 96px);
  overflow: hidden;
  background:
    radial-gradient(circle at 90% 48%, rgba(88, 166, 241, 0.64) 0, rgba(88, 166, 241, 0.22) 20%, transparent 39%),
    radial-gradient(circle at 6% 92%, rgba(92, 185, 246, 0.25) 0, transparent 28%),
    linear-gradient(115deg, #eef7ff 0%, #f1f5ff 54%, #e8f4ff 100%);
}

.login-card {
  position: relative;
  width: min(70vw, 1320px, 152vh);
  aspect-ratio: 1638 / 774;
  overflow: hidden;
  background: #fff;
  border: 9px solid rgba(255, 255, 255, 0.82);
  border-radius: 14px;
  box-shadow: 0 20px 52px rgba(75, 119, 164, 0.09);
  transform: translateY(-1.5%);
}

.promo-art {
  position: absolute;
  inset: 0 auto 0 0;
  width: 62.14%;
  overflow: hidden;
  background: #eef6ff;
}

.promo-art img {
  position: absolute;
  top: -24.2%;
  left: -21.51%;
  width: 203.98%;
  max-width: none;
  user-select: none;
  pointer-events: none;
}

.form-panel {
  position: absolute;
  inset: 0 0 0 62.14%;
  overflow: hidden;
  background: #fff;
}

.qr-corner {
  position: absolute;
  top: -1px;
  right: -1px;
  width: 29.3%;
  aspect-ratio: 1;
  overflow: hidden;
  background: #eef7ff;
  clip-path: polygon(0 0, 100% 0, 100% 100%);
}

.qr-slice {
  position: absolute;
  top: 10%;
  right: 4%;
  width: 56%;
  height: 56%;
  overflow: hidden;
}

.qr-slice img {
  position: absolute;
  top: -211%;
  left: -1724%;
  width: 2048%;
  max-width: none;
}

.login-form {
  position: absolute;
  top: 8.5%;
  left: 13.4%;
  width: 75.3%;
}

.login-form h1 {
  margin: 0 0 13.8%;
  color: #252525;
  font-family: "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: clamp(18px, 1.2vw, 25px);
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0;
}

.field {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  height: clamp(46px, 4.15vw, 64px);
  padding: 0 4.2%;
  background: #fff;
  border: 1px solid #d5d5d5;
  border-radius: 10px;
  transition: border-color 160ms ease, box-shadow 160ms ease;
}

.field:focus-within {
  border-color: #2e7cf4;
  box-shadow: 0 0 0 3px rgba(46, 124, 244, 0.11);
}

.password-field {
  margin-top: 7%;
}

.field-icon {
  width: 5%;
  min-width: 18px;
  height: auto;
  color: #3f3f3f;
}

.field-divider {
  width: 1px;
  height: 36%;
  margin: 0 5.5%;
  background: #e6e6e6;
}

.field input {
  min-width: 0;
  flex: 1;
  padding: 0;
  color: #333;
  background: transparent;
  border: 0;
  outline: 0;
  font-size: clamp(14px, 0.95vw, 18px);
  line-height: 1;
}

.field input::placeholder {
  color: #cecece;
  opacity: 1;
}

.password-toggle {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  color: #a8a8a8;
  background: transparent;
  border: 0;
  opacity: 0;
  transition: opacity 140ms ease, color 140ms ease;
}

.password-field:focus-within .password-toggle,
.password-field:hover .password-toggle {
  opacity: 1;
}

.password-toggle svg {
  width: 19px;
}

.form-options {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  margin-top: 9.4%;
  color: #4b4b4b;
  font-size: clamp(12px, 0.82vw, 16px);
}

.forgot-link {
  padding: 5px 0;
  color: #9d9d9d;
  background: none;
  border: 0;
  font: inherit;
  cursor: pointer;
}

.forgot-link:hover {
  color: #317cf1;
}

.verification-step {
  color: #3f4e63;
  font-size: clamp(13px, 0.88vw, 16px);
  line-height: 1.6;
}

.verify-link, .sms-input button {
  display: block;
  width: 100%;
  padding: 12px;
  color: #fff;
  background: #317cf1;
  border: 0;
  border-radius: 6px;
  text-align: center;
  text-decoration: none;
  font: inherit;
  cursor: pointer;
}

.verify-hint { color: #718096; font-size: 12px; }
.sms-send, .restart-link {
  margin-top: 14px;
  padding: 6px 0;
  color: #317cf1;
  background: transparent;
  border: 0;
  font: inherit;
  cursor: pointer;
}
.sms-input { display: flex; gap: 8px; margin-top: 10px; }
.sms-input input { min-width: 0; width: 45%; padding: 10px; border: 1px solid #d5d5d5; border-radius: 6px; font: inherit; }
.sms-input button { flex: 1; width: auto; padding: 10px; }
.verification-step button:disabled { opacity: 0.6; cursor: wait; }

.submit-button {
  width: 100%;
  height: clamp(46px, 4.15vw, 64px);
  margin-top: 29%;
  color: #fff;
  background: #317cf1;
  border: 1px solid #317cf1;
  border-radius: 5px;
  font-size: clamp(15px, 0.95vw, 18px);
  letter-spacing: 0.1em;
  cursor: pointer;
  transition: background-color 160ms ease, transform 100ms ease, opacity 160ms ease;
}

.submit-button:hover {
  background: #246fe5;
}

.submit-button:active {
  transform: scale(0.99);
}

.submit-button:disabled {
  cursor: wait;
  opacity: 0.72;
}

.assistant-avatar {
  position: fixed;
  z-index: 3;
  top: 12.8%;
  right: 0.65%;
  display: grid;
  place-items: center;
  width: clamp(44px, 2.8vw, 57px);
  aspect-ratio: 1;
  padding: 0;
  background: #fff;
  border: 1px solid rgba(55, 89, 119, 0.15);
  border-radius: 50%;
  box-shadow: 0 3px 7px rgba(50, 78, 106, 0.24);
  cursor: pointer;
}

.assistant-avatar span {
  font-size: clamp(27px, 1.8vw, 36px);
  line-height: 1;
}

.sponsor-note {
  position: fixed;
  bottom: 5.8%;
  left: 50%;
  margin: 0;
  color: rgba(56, 91, 126, 0.62);
  font-size: clamp(12px, 0.72vw, 14px);
  letter-spacing: 0.04em;
  transform: translateX(-50%);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 900px) {
  .login-page {
    min-height: 100dvh;
    padding: 28px 18px;
    overflow-y: auto;
  }

  .login-card {
    width: min(100%, 540px);
    aspect-ratio: auto;
    min-height: 650px;
    border-width: 8px;
    transform: none;
  }

  .promo-art {
    position: relative;
    width: 100%;
    height: 265px;
  }

  .promo-art img {
    top: -24.2%;
    left: -21.51%;
    width: 203.98%;
  }

  .form-panel {
    position: relative;
    inset: auto;
    min-height: 414px;
  }

  .qr-corner {
    display: none;
  }

  .login-form {
    position: relative;
    top: auto;
    left: auto;
    width: auto;
    padding: 34px 30px 30px;
  }

  .login-form h1 {
    margin-bottom: 30px;
    font-size: 24px;
  }

  .field {
    height: 56px;
  }

  .password-field {
    margin-top: 18px;
  }

  .form-options {
    margin-top: 22px;
  }

  .submit-button {
    height: 56px;
    margin-top: 52px;
  }

  .assistant-avatar {
    display: none;
  }

  .sponsor-note {
    position: static;
    margin-top: 18px;
    text-align: center;
    transform: none;
  }
}
</style>
