<script setup lang="ts">
import { onMounted, ref } from "vue";
import { ElButton, ElMessage, ElTable, ElTableColumn } from "element-plus";

import { appUrl } from "../app-path";

type LoginLog = {
  time?: string;
  account?: string;
  ip?: string;
  location?: string;
  userAgent?: string;
};

const rows = ref<LoginLog[]>([]);
const loading = ref(true);

function formatTime(value?: string) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { hour12: false });
}

async function load() {
  loading.value = true;
  try {
    const response = await fetch(appUrl("/api/login-logs?limit=300"), { cache: "no-store" });
    if (response.status === 401) {
      window.location.replace(appUrl("/login"));
      return;
    }
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "日志读取失败");
    rows.value = payload.logs || [];
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "日志读取失败");
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="logs-page">
    <header class="logs-nav">
      <a class="back-link" :href="appUrl('/groupbuy')">‹ 返回数据中心</a>
      <div class="nav-actions">
        <el-button round @click="load">刷新</el-button>
        <el-button round type="primary" tag="a" :href="appUrl('/logout')">退出</el-button>
      </div>
    </header>

    <main class="logs-main">
      <section class="logs-title">
        <div class="title-heading">
          <span>安全与审计</span>
          <h1>登录记录</h1>
        </div>
        <p>最近的成功登录记录，帮助你确认账号访问情况。</p>
      </section>

      <section class="logs-card">
        <el-table v-loading="loading" :data="rows" empty-text="暂无登录记录" table-layout="auto">
          <el-table-column label="时间" min-width="178">
            <template #default="scope">{{ formatTime(scope.row.time) }}</template>
          </el-table-column>
          <el-table-column prop="account" label="账号" min-width="130" />
          <el-table-column prop="ip" label="IP 地址" min-width="138" />
          <el-table-column prop="location" label="位置" min-width="150" />
          <el-table-column prop="userAgent" label="设备" min-width="320" show-overflow-tooltip />
        </el-table>
      </section>
    </main>
  </div>
</template>

<style scoped>
.logs-page {
  min-height: 100vh;
  background: #f5f5f7;
}

.logs-nav {
  position: sticky;
  z-index: 10;
  top: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 52px;
  padding: 0 max(16px, calc((100vw - 1440px) / 2));
  background: rgba(245, 245, 247, 0.78);
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
  backdrop-filter: saturate(180%) blur(20px);
}

.back-link {
  color: #0066cc;
  text-decoration: none;
  font-size: 13px;
  line-height: 32px;
}

.nav-actions {
  display: flex;
  gap: 6px;
}

.nav-actions :deep(.el-button) {
  min-height: 32px;
  height: 32px;
  padding: 0 14px;
  font-size: 13px;
}

.logs-main {
  width: min(1440px, calc(100% - 32px));
  margin: 0 auto;
  padding: 20px 0 32px;
}

.logs-title {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  max-width: none;
  margin: 0 0 14px;
  padding: 0 4px;
  background: transparent;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  overflow: visible;
}

.title-heading {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.logs-title span {
  color: #0066cc;
  padding: 3px 8px;
  background: rgba(0, 102, 204, 0.08);
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.logs-title h1 {
  margin: 0;
  font-size: 28px;
  line-height: 1.15;
  letter-spacing: -0.035em;
}

.logs-title p {
  margin: 0 0 2px;
  color: #6e6e73;
  font-size: 13px;
  white-space: nowrap;
}

.logs-card {
  margin: 0;
  padding: 0 12px 8px;
  background: #fff;
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: 12px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.035);
  overflow: hidden;
}

:deep(.el-table),
:deep(.el-table tr),
:deep(.el-table th.el-table__cell) {
  background: transparent;
}

:deep(.el-table th.el-table__cell) {
  color: #6e6e73;
  font-size: 12px;
  font-weight: 600;
}

:deep(.el-table .el-table__cell) {
  padding: 8px 0;
}

:deep(.el-table th.el-table__cell) {
  padding: 9px 0 7px;
}

:deep(.el-table .cell) {
  padding: 0 10px;
  line-height: 20px;
}

:deep(.el-table td.el-table__cell),
:deep(.el-table th.el-table__cell) {
  border-bottom-color: rgba(0, 0, 0, 0.08);
}

:deep(.el-table td.el-table__cell) {
  color: #323235;
  font-size: 13px;
}

@media (max-width: 640px) {
  .logs-nav {
    padding: 0 12px;
  }

  .logs-main {
    width: calc(100% - 20px);
    padding: 14px 0 24px;
  }

  .logs-title {
    display: block;
    margin-bottom: 10px;
  }

  .title-heading {
    gap: 8px;
  }

  .logs-title h1 {
    font-size: 23px;
  }

  .logs-title p {
    margin-top: 6px;
    white-space: normal;
  }

  .logs-card {
    padding-inline: 6px;
    overflow-x: auto;
  }

  .logs-card :deep(.el-table) {
    min-width: 920px;
  }
}
</style>
