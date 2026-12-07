<script setup lang="ts">
import { computed, onMounted } from "vue";

import shell from "./legacy-shell.html?raw";
import { appPathname } from "./app-path";
import LoginView from "./views/LoginView.vue";
import LoginLogsView from "./views/LoginLogsView.vue";

const pathname = appPathname(window.location.pathname).replace(/\/+$/, "") || "/";
const currentView = computed(() => {
  if (pathname === "/login") return "login";
  if (pathname === "/logs") return "logs";
  return "dashboard";
});

onMounted(async () => {
  if (currentView.value === "dashboard") await import("./legacy-board");
});
</script>

<template>
  <LoginView v-if="currentView === 'login'" />
  <LoginLogsView v-else-if="currentView === 'logs'" />
  <div v-else class="dashboard-root" v-html="shell" />
</template>
