// @ts-nocheck
/* Compatibility bridge for the verified dashboard behavior. */
import { appUrl } from "./app-path";

export {};
      const state = {
        activePage: "reconciliation",
        navExpandedGroup: "reconciliation",
        groupbuy: null,
        binding: null,
        orderReconciliationLoaded: false,
        reconciliation: null,
        reconciliationRecords: null,
        reconciliationSource: "processed",
        reconciliationStatus: "all",
        reconciliationPage: 1,
        reconciliationQuery: "",
        reconciliationFilters: {
          beginDate: "",
          endDate: "",
          billNo: "",
          cardNo: ""
        },
        groupbuyFilters: {
          keyword: "",
          beginDate: "",
          endDate: ""
        },
        groupbuyQuery: "",
        groupbuyTab: "spu",
        successPage: 1,
        pendingPage: 1,
        rankingPage: 1,
        bindingPage: 1,
        bindingSort: "range",
        bindingFilters: {
          beginDate: "",
          endDate: ""
        },
        salesAnalysis: null,
        salesView: "shop",
        salesPage: 1,
        salesSort: {
          shop: { key: "", dir: "desc" },
          cobuilder: { key: "", dir: "desc" },
          course: { key: "", dir: "desc" }
        },
        salesFilters: {
          beginDate: "",
          endDate: "",
          courseNames: [],
          keyword: "",
          role: "",
          shopKeyword: "",
          cobuilderKeyword: "",
          shopId: 0,
          personKey: "",
          unmatched: false,
          memberHandset: ""
        },
        salesDetail: {
          mode: "people",
          shopId: 0,
          shopName: "",
          cobuilderName: "",
          courseName: "",
          personKey: "",
          unmatched: false,
          people: [],
          orders: []
        },
        orderDetail: {
          title: "",
          subtitle: "",
          rows: [],
          query: ""
        },
        orgTree: null,
        orgQuery: "",
        orgExpanded: new Set(),
        salesSyncWatching: false,
        orgSearchApplied: "",
        pageSize: 20
      };

      const $ = (id) => document.getElementById(id);
      const maxQueryRangeDays = 93;
      const money = (value) => `¥${Number(value || 0).toFixed(2)}`;
      const fenMoney = (value) => money(Number(value || 0) / 100);
      const pct = (value) => `${(Number(value || 0) * 100).toFixed(1)}%`;
      const escapeHtml = (value) =>
        String(value || "").replace(/[&<>"']/g, (char) => ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;"
        })[char]);
      const dateKey = (date) =>
        [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
      const exportLabels = {
        groupId: "拼团ID",
        leaderName: "团长",
        leaderPhone: "团长手机号",
        leaderPhoneMasked: "团长手机号脱敏",
        title: "拼团商品名",
        createdAt: "开团时间",
        targetCount: "成团目标单数",
        joinedCount: "参团单数",
        paidOrders: "有效订单数",
        amount: "有效金额",
        totalGroups: "开团数",
        successGroups: "已成团数",
        pendingGroups: "未成团数",
        latestOrderAt: "最近出单时间",
        successRate: "成团率",
        orderDetails: "客户明细",
        orderId: "订单ID",
        customerName: "客户姓名",
        customerPhone: "客户手机号",
        customerPhoneMasked: "客户手机号脱敏",
        payTime: "支付时间",
        groupStatus: "拼团状态",
        orderStatus: "订单状态",
        isOpenGroupOrder: "是否开团订单",
        remaining: "还差单数",
        isSuccess: "是否已成团",
        rawStatus: "原始状态"
      };

      function currentMonthRange() {
        const now = new Date();
        return {
          beginDate: dateKey(new Date(now.getFullYear(), now.getMonth(), 1)),
          endDate: dateKey(now)
        };
      }

      function todayRange() {
        const today = dateKey(new Date());
        return {
          beginDate: today,
          endDate: today
        };
      }

      function yesterdayRange() {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const value = dateKey(yesterday);
        return { beginDate: value, endDate: value };
      }

      function previousMonthRange() {
        const now = new Date();
        return {
          beginDate: dateKey(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
          endDate: dateKey(new Date(now.getFullYear(), now.getMonth(), 0))
        };
      }

      function rollingTwoMonthRange() {
        const end = new Date();
        const begin = new Date(end.getFullYear(), end.getMonth() - 2, end.getDate());
        return { beginDate: dateKey(begin), endDate: dateKey(end) };
      }

      function currentYearRange() {
        const now = new Date();
        return { beginDate: dateKey(new Date(now.getFullYear(), 0, 1)), endDate: dateKey(now) };
      }

      function datePresetRange(preset) {
        if (preset === "today") return todayRange();
        if (preset === "yesterday") return yesterdayRange();
        if (preset === "previous-month") return previousMonthRange();
        if (preset === "last-two-months") return rollingTwoMonthRange();
        if (preset === "current-year") return currentYearRange();
        return currentMonthRange();
      }

      function dateRangeInputIds(target) {
        if (target === "binding") return ["bindingBeginDateInput", "bindingEndDateInput"];
        if (target === "reconciliation") return ["reconciliationBeginDateInput", "reconciliationEndDateInput"];
        if (target === "sales-analysis") return ["salesBeginDateInput", "salesEndDateInput"];
        return ["beginDateInput", "endDateInput"];
      }

      function updateDatePresetState(target) {
        const [beginId, endId] = dateRangeInputIds(target);
        const beginDate = $(beginId)?.value || "";
        const endDate = $(endId)?.value || "";
        document.querySelectorAll(`[data-date-target="${target}"][data-date-preset]`).forEach((button) => {
          const range = datePresetRange(button.dataset.datePreset);
          button.classList.toggle("active", range.beginDate === beginDate && range.endDate === endDate);
        });
      }

      function applyDatePreset(target, preset) {
        const range = datePresetRange(preset);
        const [beginId, endId] = dateRangeInputIds(target);
        $(beginId).value = range.beginDate;
        $(endId).value = range.endDate;
        updateDatePresetState(target);
        if (target === "binding") {
          $("applyBindingFilterBtn").click();
        } else if (target === "reconciliation") {
          $("reconciliationSearchBtn").click();
        } else if (target === "sales-analysis") {
          $("applySalesFilterBtn").click();
        } else {
          $("applyGroupbuyFilterBtn").click();
        }
      }

      function dateValue(dateText) {
        const match = String(dateText || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!match) return 0;
        return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
      }

      function queryRangeDays(beginDate, endDate) {
        const begin = dateValue(beginDate);
        const end = dateValue(endDate);
        if (!begin || !end) return 0;
        return Math.floor((Math.abs(end - begin)) / 86400000) + 1;
      }

      function validateQueryRange(beginDate, endDate) {
        const days = queryRangeDays(beginDate, endDate);
        if (days > maxQueryRangeDays) {
          window.alert(`查询时间跨度最多只能 ${maxQueryRangeDays} 天，请缩小日期范围。`);
          return false;
        }
        return true;
      }

      function metric(label, value) {
        return `<div class="metric"><div class="label">${label}</div><div class="value">${value}</div></div>`;
      }

      function bindingStats(input) {
        return {
          totalBindings: Number(input?.totalBindings || 0),
          phoneObtained: Number(input?.phoneObtained || 0),
          phoneMissing: Number(input?.phoneMissing || 0)
        };
      }

      function metricGroup(label, stats) {
        const value = bindingStats(stats);
        return `
          <div class="metric">
            <div class="label">${label}</div>
            <div class="metric-parts">
              <span class="metric-main">${value.totalBindings}</span>
              <span class="metric-sub">（${value.phoneObtained}/${value.phoneMissing}）</span>
            </div>
          </div>
        `;
      }

      function bindingStatCell(stats) {
        const value = bindingStats(stats);
        return `
          <div class="binding-stats">
            <span class="binding-main">${value.totalBindings}</span>
            <span class="binding-sub">（${value.phoneObtained}/${value.phoneMissing}）</span>
          </div>
        `;
      }

      function loadingMetric() {
        return '<div class="metric loading"><span class="skeleton-line wide"></span><span class="skeleton-line value"></span></div>';
      }

      function loadingState(title = "数据正在加载中", copy = "正在连接数据源并计算当前筛选范围，请稍等") {
        return `
          <div class="loading-state">
            <div class="loading-spinner" aria-hidden="true"></div>
            <div>
              <div class="loading-title">${title}</div>
              <div class="loading-copy">${copy}</div>
            </div>
          </div>
        `;
      }

      function pageRows(rows, page) {
        const start = (page - 1) * state.pageSize;
        return rows.slice(start, start + state.pageSize);
      }

      function pagerHtml(type, page, totalPages, totalCount) {
        return `
          <span class="pager-meta">第
            <input class="pager-input" type="number" min="1" max="${totalPages}" step="1" value="${page}" inputmode="numeric" data-page-input="${type}" data-page-current="${page}" data-page-max="${totalPages}" aria-label="跳转到页码">
            / ${totalPages} 页，共 ${totalCount} 条
          </span>
          <button type="button" data-page-action="${type}:prev" ${page <= 1 ? "disabled" : ""}>上一页</button>
          <button type="button" data-page-action="${type}:next" ${page >= totalPages ? "disabled" : ""}>下一页</button>
        `;
      }

      function renderPager(id, rows, page, type) {
        const totalPages = Math.max(1, Math.ceil(rows.length / state.pageSize));
        const safePage = Math.min(Math.max(page, 1), totalPages);
        $(id).innerHTML = rows.length > state.pageSize ? pagerHtml(type, safePage, totalPages, rows.length) : "";
        return safePage;
      }

      function clampPagerPage(value, maxPage) {
        const parsed = Number.parseInt(String(value), 10);
        const totalPages = Math.max(1, Number(maxPage) || 1);
        if (!Number.isFinite(parsed)) return 0;
        return Math.min(Math.max(parsed, 1), totalPages);
      }

      function goToPagerPage(type, page) {
        if (type === "pending") {
          state.pendingPage = page;
          renderPendingDetail();
          return;
        }
        if (type === "success") {
          state.successPage = page;
          renderSuccessList(state.groupbuy);
          return;
        }
        if (type === "ranking") {
          state.rankingPage = page;
          renderLeaderRankings(state.groupbuy);
          return;
        }
        if (type === "binding") {
          state.bindingPage = page;
          renderBindingTop(state.binding);
          return;
        }
        if (type === "reconciliation") {
          if (state.reconciliationPage === page) return;
          state.reconciliationPage = page;
          refreshReconciliation();
          return;
        }
        if (type === "sales" && state.salesAnalysis) {
          state.salesPage = page;
          renderSalesAnalysis(state.salesAnalysis);
        }
      }

      function renderGroupbuyLoading() {
        $("groupbuyMetrics").innerHTML = Array.from({ length: 6 }, loadingMetric).join("");
        $("spuHint").textContent = "正在读取拼团订单并按商品汇总";
        $("successHint").textContent = "正在读取当前范围内已成团团长";
        $("detailHint").textContent = "正在读取未成团";
        $("rankingHint").textContent = "正在按团长手机号统计有效订单";
        $("spuRows").innerHTML = `<tr><td colspan="7">${loadingState()}</td></tr>`;
        $("successList").innerHTML = loadingState("已成团列表加载中", "正在统计当前范围内成团记录");
        $("successPager").innerHTML = "";
        $("detailRows").innerHTML = loadingState("未成团加载中", "正在整理团长、手机号和商品标题");
        $("detailPager").innerHTML = "";
        $("rankingRows").innerHTML = `<tr><td colspan="9">${loadingState("团长排行加载中", "正在按手机号合并团长订单")}</td></tr>`;
        $("rankingPager").innerHTML = "";
      }

      function renderBindingLoading() {
        $("bindingMetrics").innerHTML = Array.from({ length: 3 }, loadingMetric).join("");
        $("bindingHint").textContent = "正在读取合伙人绑定数据";
        $("bindingRows").innerHTML = `<tr><td colspan="5">${loadingState("绑定数据加载中", "正在按合伙人汇总累计、昨日和区间数据")}</td></tr>`;
        $("bindingPager").innerHTML = "";
      }

      function renderGroupbuyMetrics(board) {
        $("groupbuyMetrics").innerHTML = [
          metric("有效订单", `${board.summary.totalOrders} 单`),
          metric("有效金额", money(board.summary.totalAmount)),
          metric("开团数", `${board.summary.totalGroups} 个`),
          metric("已成团", `${board.summary.successGroups} 个`),
          metric("未成团", `${board.summary.pendingGroups} 个`),
          metric("成团率", pct(board.summary.successRate))
        ].join("");
      }

      function renderBindingMetrics(board) {
        const rangeText = bindingRangeText(board);
        $("bindingMetrics").innerHTML = [
          metricGroup("累计", board.cumulative),
          metricGroup("昨日", board.yesterday),
          metricGroup(rangeText, board.range)
        ].join("");
      }

      function renderSpuGroups(board) {
        const rows = board.spuGroups || [];
        const keyword = board.keyword ? `，商品名包含“${board.keyword}”` : "，全部拼团商品";
        $("spuHint").textContent = `当前显示 ${rows.length} 个拼团商品，统计范围 ${board.reportDate}${keyword}`;
        if (rows.length === 0) {
          $("spuRows").innerHTML = '<tr><td colspan="7"><div class="empty">没有匹配的拼团商品</div></td></tr>';
          return;
        }
        $("spuRows").innerHTML = rows
          .map(
            (item) => `
              <tr>
                <td>${item.title || "未命名拼团商品"}</td>
                <td>${item.totalGroups}</td>
                <td>${item.totalOrders}</td>
                <td>${money(item.totalAmount)}</td>
                <td>${item.successGroups}</td>
                <td>${item.pendingGroups}</td>
                <td>${pct(item.successRate)}</td>
              </tr>
            `
          )
          .join("");
      }

      function detailButton(item, label) {
        const id = escapeHtml(item.groupId || "");
        return `<button class="link-button" type="button" data-detail-scope="group" data-detail-key="${id}">${escapeHtml(label)}</button>`;
      }

      function rankingDetailButton(item, label) {
        const key = escapeHtml(item.leaderPhone || item.leaderPhoneMasked || item.leaderName || "");
        return `<button class="link-button" type="button" data-detail-scope="leader" data-detail-key="${key}">${escapeHtml(label)}</button>`;
      }

      function leaderRow(item, index, rightHtml, metaHtml) {
        return `
          <div class="leader">
            <div class="rank">${index + 1}</div>
            <div>
              <div class="name">${item.leaderName || item.name}</div>
              <div class="meta">${metaHtml}</div>
            </div>
            <div class="remain">${rightHtml}</div>
          </div>
        `;
      }

      function renderSuccessList(board) {
        const rows = board.succeeded || [];
        state.successPage = renderPager("successPager", rows, state.successPage, "success");
        const visibleRows = pageRows(rows, state.successPage);
        $("successHint").textContent = `当前已成团 ${rows.length} 个，每页 20 条`;
        if (rows.length === 0) {
          $("successList").innerHTML = '<div class="empty">当前范围暂无已成团数据</div>';
          return;
        }
        $("successList").innerHTML = visibleRows
          .map((item, index) =>
            leaderRow(
              item,
              (state.successPage - 1) * state.pageSize + index,
              `已成团<span>${escapeHtml(item.title || "拼团商品")}</span>`,
              `${escapeHtml(item.leaderPhoneMasked)} ｜ ${detailButton(item, `有效 ${item.paidOrders} 单`)} ｜ ${money(item.amount)}`
            )
          )
          .join("");
      }

      function filteredPendingRows() {
        const board = state.groupbuy;
        if (!board) return [];
        const q = state.groupbuyQuery.trim().toLowerCase();
        return (board.pending || []).filter((item) => {
          const text = `${item.leaderName} ${item.leaderPhone} ${item.leaderPhoneMasked} ${item.title}`.toLowerCase();
          return !q || text.includes(q);
        });
      }

      function renderPendingDetail() {
        const rows = filteredPendingRows();
        state.pendingPage = renderPager("detailPager", rows, state.pendingPage, "pending");
        const visibleRows = pageRows(rows, state.pendingPage);
        $("detailHint").textContent = `当前共 ${rows.length} 条未成团，支持按团长、手机号、标题搜索`;
        if (rows.length === 0) {
          $("detailRows").innerHTML = '<div class="empty">没有匹配的数据</div>';
          return;
        }
        $("detailRows").innerHTML = visibleRows
          .map((item, index) =>
            leaderRow(
              item,
              (state.pendingPage - 1) * state.pageSize + index,
              `${item.remaining} 单<span>还差</span>`,
              `${escapeHtml(item.leaderPhoneMasked)} ｜ ${detailButton(item, `有效 ${item.paidOrders} 单`)} ｜ ${money(item.amount)} ｜ ${escapeHtml(item.createdAt || "未知")} ｜ ${escapeHtml(item.title || "未命名活动")}`
            )
          )
          .join("");
      }

      function renderLeaderRankings(board) {
        const rows = board.leaderRankings || [];
        state.rankingPage = renderPager("rankingPager", rows, state.rankingPage, "ranking");
        const visibleRows = pageRows(rows, state.rankingPage);
        $("rankingHint").textContent = `当前共 ${rows.length} 位团长，按有效订单数降序，每页 20 条`;
        if (rows.length === 0) {
          $("rankingRows").innerHTML = '<tr><td colspan="9"><div class="empty">当前范围暂无团长排行数据</div></td></tr>';
          return;
        }
        $("rankingRows").innerHTML = visibleRows
          .map((item, index) => {
            const rank = (state.rankingPage - 1) * state.pageSize + index + 1;
            return `
              <tr>
                <td>${rank}</td>
                <td>${escapeHtml(item.leaderName || "未命名团长")}</td>
                <td>${escapeHtml(item.leaderPhoneMasked || "未知")}</td>
                <td>${rankingDetailButton(item, `${Number(item.paidOrders || 0)} 单`)}</td>
                <td>${money(item.amount)}</td>
                <td>${Number(item.totalGroups || 0)}</td>
                <td>${Number(item.successGroups || 0)}</td>
                <td>${Number(item.pendingGroups || 0)}</td>
                <td>${escapeHtml(item.latestOrderAt || "未知")}</td>
              </tr>
            `;
          })
          .join("");
      }

      function flattenForExport(value, prefix = "", output = {}) {
        if (Array.isArray(value)) {
          if (value.length === 0) {
            output[prefix] = "";
            return output;
          }
          value.forEach((item, index) => flattenForExport(item, `${prefix}.${index + 1}`, output));
          return output;
        }
        if (value && typeof value === "object") {
          Object.entries(value).forEach(([key, item]) => {
            const nextKey = prefix ? `${prefix}.${key}` : key;
            flattenForExport(item, nextKey, output);
          });
          return output;
        }
        output[prefix] = value ?? "";
        return output;
      }

      function exportableRows(rows) {
        return rows.map((row, index) => ({
          序号: index + 1,
          ...flattenForExport(row)
        }));
      }

      function exportColumnLabel(key) {
        if (key === "序号") return key;
        const parts = key.split(".");
        const first = parts.shift();
        return [exportLabels[first] || first, ...parts].join(".");
      }

      function excelCell(value) {
        if (typeof value === "boolean") return value ? "是" : "否";
        if (typeof value === "number") return String(value);
        return escapeHtml(value);
      }

      function downloadExcel(filename, sheetName, rows) {
        if (!rows.length) {
          window.alert("当前没有可导出的数据。");
          return;
        }
        const flattenedRows = exportableRows(rows);
        const columns = [...new Set(flattenedRows.flatMap((row) => Object.keys(row)))];
        const table = `
          <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
            <head>
              <meta charset="utf-8" />
              <style>
                table { border-collapse: collapse; }
                th, td { border: 1px solid #d9e2ec; padding: 6px 8px; mso-number-format:"\\@"; }
                th { background: #eef6f4; font-weight: bold; }
              </style>
            </head>
            <body>
              <table>
                <thead><tr>${columns.map((key) => `<th>${escapeHtml(exportColumnLabel(key))}</th>`).join("")}</tr></thead>
                <tbody>
                  ${flattenedRows
                    .map((row) => `<tr>${columns.map((key) => `<td>${excelCell(row[key])}</td>`).join("")}</tr>`)
                    .join("")}
                </tbody>
              </table>
            </body>
          </html>
        `;
        const blob = new Blob(["\ufeff", table], { type: "application/vnd.ms-excel;charset=utf-8" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = `${filename}-${sheetName}-${dateKey(new Date())}.xls`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(link.href);
      }

      function stripOrderDetails(rows) {
        return rows.map(({ orderDetails, ...row }) => row);
      }

      function leaderCustomerDetailRows() {
        const rows = state.groupbuy?.leaderRankings || [];
        return rows.flatMap((leader, leaderIndex) =>
          (leader.orderDetails || []).map((detail, detailIndex) => ({
            团长排名: leaderIndex + 1,
            团长: detail.leaderName || leader.leaderName || "",
            团长手机号: detail.leaderPhone || leader.leaderPhone || detail.leaderPhoneMasked || leader.leaderPhoneMasked || "",
            购买客户: detail.customerName || "",
            客户手机号: detail.customerPhone || detail.customerPhoneMasked || "",
            是否开团订单: Boolean(detail.isOpenGroupOrder),
            支付时间: detail.payTime || "",
            订单金额: Number(detail.amount || 0),
            拼团商品: detail.title || "",
            成团状态: detail.groupStatus || "",
            订单号: detail.orderId || "",
            明细序号: detailIndex + 1
          }))
        );
      }

      function exportGroupbuyRows(type) {
        const board = state.groupbuy;
        if (!board) {
          window.alert("数据还没有加载完成。");
          return;
        }
        if (type === "success") {
          downloadExcel("恒奕美源拼团", "已成团", stripOrderDetails(board.succeeded || []));
          return;
        }
        if (type === "ranking") {
          downloadExcel("恒奕美源拼团", "团长排行", stripOrderDetails(board.leaderRankings || []));
          return;
        }
        if (type === "rankingDetails") {
          downloadExcel("恒奕美源拼团", "团长客户明细", leaderCustomerDetailRows());
          return;
        }
        downloadExcel("恒奕美源拼团", "未成团", stripOrderDetails(filteredPendingRows()));
      }

      function allGroupRows() {
        const board = state.groupbuy;
        return board?.all || [...(board?.pending || []), ...(board?.succeeded || [])];
      }

      function findGroup(groupId) {
        return allGroupRows().find((item) => String(item.groupId) === String(groupId));
      }

      function findLeaderRanking(key) {
        const rows = state.groupbuy?.leaderRankings || [];
        return rows.find((item) =>
          [item.leaderPhone, item.leaderPhoneMasked, item.leaderName].some((value) => String(value || "") === String(key))
        );
      }

      function openOrderDetails(scope, key) {
        const source = scope === "leader" ? findLeaderRanking(key) : findGroup(key);
        if (!source) {
          window.alert("没有找到对应的订单明细。");
          return;
        }
        const rows = [...(source.orderDetails || [])].sort((a, b) => dateValueFromText(b.payTime) - dateValueFromText(a.payTime));
        state.orderDetail = {
          title: scope === "leader" ? `${source.leaderName || "未命名团长"}的客户明细` : `${source.title || "拼团"}客户明细`,
          subtitle:
            scope === "leader"
              ? `${source.leaderPhoneMasked || "未知手机号"} ｜ 共 ${source.totalGroups || 0} 个拼团`
              : `${source.leaderName || "未命名团长"} ｜ ${source.leaderPhoneMasked || "未知手机号"} ｜ ${source.isSuccess ? "已成团" : "未成团"}`,
          rows,
          query: ""
        };
        $("orderDetailSearchInput").value = "";
        $("orderDetailOverlay").classList.add("active");
        $("orderDetailOverlay").setAttribute("aria-hidden", "false");
        renderOrderDetails();
      }

      function dateValueFromText(value) {
        if (!value) return 0;
        const date = new Date(String(value).replace(/^(\d{4})-(\d{1,2})-(\d{1,2})/, "$1/$2/$3"));
        return Number.isNaN(date.getTime()) ? 0 : date.getTime();
      }

      function filteredOrderDetails() {
        const q = state.orderDetail.query.trim().toLowerCase();
        return state.orderDetail.rows.filter((item) => {
          const text = `${item.customerName} ${item.customerPhone} ${item.customerPhoneMasked} ${item.title}`.toLowerCase();
          return !q || text.includes(q);
        });
      }

      function exportOrderDetailRows() {
        return filteredOrderDetails().map(({ groupStatus, orderStatus, ...item }) => item);
      }

      function renderOrderDetails() {
        const rows = filteredOrderDetails();
        const totalAmount = rows.reduce((sum, item) => sum + Number(item.amount || 0), 0);
        const customerCount = new Set(rows.map((item) => item.customerPhone || item.customerName || item.orderId).filter(Boolean)).size;
        $("orderDetailTitle").textContent = state.orderDetail.title || "客户明细";
        $("orderDetailSubtitle").textContent = state.orderDetail.subtitle || "查看有效订单对应的购买客户";
        $("orderDetailSummary").innerHTML = [
          `<span>有效订单 ${rows.length} 单</span>`,
          `<span>有效金额 ${money(totalAmount)}</span>`,
          `<span>客户 ${customerCount} 人</span>`
        ].join("");
        if (rows.length === 0) {
          $("orderDetailRows").innerHTML = '<tr><td colspan="7"><div class="empty">没有匹配的客户明细</div></td></tr>';
          return;
        }
        $("orderDetailRows").innerHTML = rows
          .map((item, index) => `
            <tr>
              <td>${index + 1}</td>
              <td>${escapeHtml(item.customerName || "未命名客户")}</td>
              <td>${escapeHtml(item.customerPhoneMasked || "未知")}</td>
              <td>${escapeHtml(item.payTime || "未知")}</td>
              <td>${money(item.amount)}</td>
              <td>${escapeHtml(item.title || "未命名拼团商品")}</td>
              <td>${escapeHtml(item.leaderName || "未命名团长")}</td>
            </tr>
          `)
          .join("");
      }

      function closeOrderDetails() {
        $("orderDetailOverlay").classList.remove("active");
        $("orderDetailOverlay").setAttribute("aria-hidden", "true");
      }

      function bindingRangeText(board) {
        const beginDate = board?.filters?.beginDate || state.bindingFilters.beginDate;
        const endDate = board?.filters?.endDate || state.bindingFilters.endDate;
        const today = dateKey(new Date());
        if (beginDate && beginDate === endDate && beginDate === today) return "今天";
        return board?.rangeLabel || (beginDate && endDate ? (beginDate === endDate ? beginDate : `${beginDate} 至 ${endDate}`) : "区间");
      }

      function renderBindingTop(board) {
        const sortLabels = { range: "区间", yesterday: "昨日", cumulative: "累计" };
        const rangeText = bindingRangeText(board);
        const rangeLabel = rangeText ? `（${rangeText}）` : "";
        $("bindingRangeHead").textContent = rangeText === "今天" ? "今天" : `区间${rangeLabel}`;
        const rows = [...(board.partners || board.topPartners || [])].sort((a, b) => {
          const aPrimary = bindingStats(a[state.bindingSort] || a).totalBindings;
          const bPrimary = bindingStats(b[state.bindingSort] || b).totalBindings;
          const aCumulative = bindingStats(a.cumulative || a).totalBindings;
          const bCumulative = bindingStats(b.cumulative || b).totalBindings;
          const aRange = bindingStats(a.range).totalBindings;
          const bRange = bindingStats(b.range).totalBindings;
          return bPrimary - aPrimary || bRange - aRange || bCumulative - aCumulative;
        });
        state.bindingPage = renderPager("bindingPager", rows, state.bindingPage, "binding");
        const visibleRows = pageRows(rows, state.bindingPage);
        const activeSortLabel = state.bindingSort === "range" ? rangeText : sortLabels[state.bindingSort];
        $("bindingHint").textContent = `当前共 ${rows.length} 位合伙人，按${activeSortLabel}绑定总数降序，每页 20 条`;
        document.querySelectorAll("[data-binding-sort]").forEach((button) => {
          button.classList.toggle("active", button.dataset.bindingSort === state.bindingSort);
        });
        if (rows.length === 0) {
          $("bindingRows").innerHTML = '<tr><td colspan="5"><div class="empty">暂无合伙人绑定数据</div></td></tr>';
          return;
        }
        $("bindingRows").innerHTML = visibleRows
          .map((item, index) => {
            const rank = (state.bindingPage - 1) * state.pageSize + index + 1;
            const cumulative = item.cumulative || item;
            const yesterday = item.yesterday || {};
            const range = item.range || {};
            return `
              <tr>
                <td>${rank}</td>
                <td>${escapeHtml(item.name || "未命名合伙人")}</td>
                <td>${bindingStatCell(cumulative)}</td>
                <td>${bindingStatCell(yesterday)}</td>
                <td>${bindingStatCell(range)}</td>
              </tr>
            `;
          }
          )
          .join("");
      }

      function renderGroupbuy(board) {
        state.groupbuy = board;
        if (board.filters) {
          state.groupbuyFilters = {
            keyword: board.filters.keyword || "",
            beginDate: board.filters.beginDate || state.groupbuyFilters.beginDate,
            endDate: board.filters.endDate || state.groupbuyFilters.endDate
          };
          $("productSearchInput").value = state.groupbuyFilters.keyword;
          $("beginDateInput").value = state.groupbuyFilters.beginDate;
          $("endDateInput").value = state.groupbuyFilters.endDate;
        }
        updateDatePresetState("groupbuy");
        $("groupbuyNotice").innerHTML = "";
        renderGroupbuyMetrics(board);
        renderSpuGroups(board);
        renderSuccessList(board);
        renderPendingDetail();
        renderLeaderRankings(board);
        renderInnerTabs();
      }

      function renderBinding(board) {
        state.binding = board;
        if (board.filters) {
          state.bindingFilters = {
            beginDate: board.filters.beginDate || state.bindingFilters.beginDate,
            endDate: board.filters.endDate || state.bindingFilters.endDate
          };
          $("bindingBeginDateInput").value = state.bindingFilters.beginDate;
          $("bindingEndDateInput").value = state.bindingFilters.endDate;
        }
        updateDatePresetState("binding");
        $("bindingNotice").innerHTML = "";
        renderBindingMetrics(board);
        renderBindingTop(board);
      }

      function salesApiPath() {
        const params = new URLSearchParams();
        if (state.salesFilters.beginDate) params.set("begin_date", state.salesFilters.beginDate);
        if (state.salesFilters.endDate) params.set("end_date", state.salesFilters.endDate);
        for (const name of state.salesFilters.courseNames || []) {
          if (name) params.append("course_name", name);
        }
        if (state.salesView === "cobuilder" || state.salesView === "course" || state.salesView === "orders") {
          params.set("view", state.salesView);
        }
        if (state.salesView === "cobuilder" && state.salesFilters.keyword) {
          params.set("keyword", state.salesFilters.keyword);
        }
        if (state.salesView === "orders") {
          if (state.salesFilters.role) params.set("role", state.salesFilters.role);
          if (state.salesFilters.shopKeyword) params.set("shop_keyword", state.salesFilters.shopKeyword);
          if (state.salesFilters.cobuilderKeyword) params.set("cobuilder_keyword", state.salesFilters.cobuilderKeyword);
          if (state.salesFilters.shopId) params.set("shop_id", String(state.salesFilters.shopId));
          if (state.salesFilters.personKey) params.set("person_key", state.salesFilters.personKey);
          if (state.salesFilters.unmatched) params.set("unmatched", "1");
          if (state.salesFilters.memberHandset) params.set("member_handset", state.salesFilters.memberHandset);
        }
        const query = params.toString();
        return query ? `/api/sales-analysis?${query}` : "/api/sales-analysis";
      }

      function normalizeCourseNames(filters) {
        const names = [...(Array.isArray(filters?.courseNames) ? filters.courseNames : [])];
        if (filters?.courseName) names.push(filters.courseName);
        return [...new Set(names.map((name) => String(name || "").trim()).filter(Boolean))];
      }

      function selectedCourseNames() {
        return Array.from(document.querySelectorAll("#salesCourseList input[type=checkbox]:checked"))
          .map((input) => input.value.trim())
          .filter(Boolean);
      }

      function salesCoursePickerLabel(names) {
        if (!names.length) return "全部套餐";
        if (names.length === 1) return names[0];
        return `已选 ${names.length} 个套餐`;
      }

      function syncSalesCoursePickerBtn(names = state.salesFilters.courseNames || []) {
        const button = $("salesCoursePickerBtn");
        if (!button) return;
        const label = salesCoursePickerLabel(names);
        button.textContent = label;
        button.title = names.length ? names.join("、") : "全部套餐";
      }

      function courseSelectionChanged(names) {
        const current = state.salesFilters.courseNames || [];
        if (names.length !== current.length) return true;
        const selected = new Set(current);
        return names.some((name) => !selected.has(name));
      }

      function setSalesCourseMenuOpen(open) {
        const menu = $("salesCourseMenu");
        const button = $("salesCoursePickerBtn");
        if (!menu || !button) return;
        const wasOpen = !menu.hidden;
        if (!open && wasOpen) {
          const names = selectedCourseNames();
          menu.hidden = true;
          button.setAttribute("aria-expanded", "false");
          if (courseSelectionChanged(names)) $("applySalesFilterBtn").click();
          return;
        }
        menu.hidden = !open;
        button.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          const search = $("salesCourseSearch");
          if (search) {
            search.value = "";
            filterSalesCourseOptions();
            search.focus();
          }
        }
      }

      function filterSalesCourseOptions() {
        const needle = String($("salesCourseSearch")?.value || "").trim().toLowerCase();
        document.querySelectorAll("#salesCourseList .sales-course-option").forEach((label) => {
          const text = String(label.textContent || "").trim().toLowerCase();
          label.hidden = Boolean(needle) && !text.includes(needle);
        });
      }

      function renderSalesCoursePicker(courses, selected) {
        const list = $("salesCourseList");
        if (!list) return;
        const selectedSet = new Set(selected || []);
        list.innerHTML = (courses || []).map((item) => {
          const name = item.name || item;
          return `<label class="sales-course-option"><input type="checkbox" value="${escapeHtml(name)}" ${selectedSet.has(name) ? "checked" : ""} /><span title="${escapeHtml(name)}">${escapeHtml(name)}</span></label>`;
        }).join("") || `<div class="empty">暂无套餐</div>`;
        syncSalesCoursePickerBtn(selected || []);
      }

      function syncSalesViewUi() {
        if (state.salesView === "unmatched") state.salesView = "shop";
        const isCobuilder = state.salesView === "cobuilder";
        const isCourse = state.salesView === "course";
        const isOrders = state.salesView === "orders";
        document.querySelectorAll("[data-sales-view]").forEach((button) => {
          button.classList.toggle("active", button.dataset.salesView === state.salesView);
        });
        $("salesKeywordField").hidden = !isCobuilder;
        $("salesOrderFilters").hidden = !isOrders;
        $("salesKeywordLabel").textContent = "共建 / 上级";
        $("salesKeywordInput").placeholder = "共建 / 上级";
        $("salesTableTitle").textContent = isOrders
          ? "订单视角"
          : isCourse
            ? "套餐视角"
            : isCobuilder
              ? "共建视角"
              : "店家视角";
        $("salesShopSection").hidden = isCobuilder || isCourse || isOrders;
        $("salesCobuilderSection").hidden = !isCobuilder;
        $("salesCourseSection").hidden = !isCourse;
        $("salesOrdersSection").hidden = !isOrders;
        syncSalesSortHeaders();
      }

      function salesViewSupportsSort(view = state.salesView) {
        return view === "shop" || view === "cobuilder" || view === "course";
      }

      function salesSortState(view = state.salesView) {
        return state.salesSort[view] || { key: "", dir: "desc" };
      }

      function salesMetricValue(row, key) {
        if (!key) return 0;
        const [bucket, field] = String(key).split(".");
        if (!field) return Number(row?.[bucket] || 0);
        return Number(row?.[bucket]?.[field] || 0);
      }

      function sortedSalesRows(rows, view = state.salesView) {
        const sort = salesSortState(view);
        if (!sort.key || !salesViewSupportsSort(view)) return rows;
        const dir = sort.dir === "asc" ? 1 : -1;
        return rows
          .map((row, index) => ({ row, index }))
          .sort((left, right) => {
            const diff = (salesMetricValue(left.row, sort.key) - salesMetricValue(right.row, sort.key)) * dir;
            return diff !== 0 ? diff : left.index - right.index;
          })
          .map((item) => item.row);
      }

      function syncSalesSortHeaders() {
        const sort = salesSortState();
        document.querySelectorAll("#salesShopTable [data-sales-sort], #salesCobuilderTable [data-sales-sort], #salesCourseTable [data-sales-sort]").forEach((header) => {
          const active = Boolean(sort.key) && header.dataset.salesSort === sort.key;
          header.classList.toggle("is-sorted", active);
          header.setAttribute("aria-sort", active ? (sort.dir === "asc" ? "ascending" : "descending") : "none");
        });
      }

      function toggleSalesSort(key) {
        if (!key || !salesViewSupportsSort()) return;
        const current = salesSortState();
        if (current.key !== key) state.salesSort[state.salesView] = { key, dir: "desc" };
        else if (current.dir === "desc") state.salesSort[state.salesView] = { key, dir: "asc" };
        else state.salesSort[state.salesView] = { key: "", dir: "desc" };
        state.salesPage = 1;
        if (state.salesAnalysis) renderSalesAnalysis(state.salesAnalysis);
      }

      function syncSalesExportBtn(hasRows) {
        const button = $("salesExportBtn");
        if (!button) return;
        button.classList.toggle("is-ready", Boolean(hasRows));
      }

      function defaultOrgExpanded(root) {
        return new Set([root?.key || "root"]);
      }

      function orgNodeMatches(node, query) {
        if (!query) return true;
        return `${node.name} ${node.phone} ${node.levelName}`.toLowerCase().includes(query);
      }

      function filterOrgNode(node, query) {
        if (!query) return node;
        const selfMatch = orgNodeMatches(node, query);
        const children = (node.children || []).map((child) => filterOrgNode(child, query)).filter(Boolean);
        if (!selfMatch && !children.length) return null;
        return { ...node, children: selfMatch ? node.children : children };
      }

      function collectOrgSearchExpanded(node, query, ancestors, keys) {
        if (orgNodeMatches(node, query)) {
          for (const key of ancestors) keys.add(key);
          if ((node.children || []).length && node.kind !== "customer") keys.add(node.key);
        }
        const next = ancestors.concat(node.key);
        for (const child of node.children || []) collectOrgSearchExpanded(child, query, next, keys);
      }

      function collectExpandableOrgKeys(node, keys) {
        if ((node.children || []).length && node.kind !== "customer") keys.add(node.key);
        for (const child of node.children || []) collectExpandableOrgKeys(child, keys);
      }

      function orgKindLabel(node) {
        if (node.kind === "root") return "平台";
        if (node.kind === "group") return "分组";
        if (node.kind === "customer") return "客户";
        return node.levelName || (node.kind === "shop" ? "店家" : "共建");
      }

      function orgChildStats(node) {
        let shops = 0;
        let cobuilders = 0;
        for (const child of node.children || []) {
          if (child.kind === "shop") shops += 1;
          else if (child.kind === "cobuilder") cobuilders += 1;
          else if (child.kind === "group") {
            const nested = orgChildStats(child);
            shops += nested.shops;
            cobuilders += nested.cobuilders;
          }
        }
        return { shops, cobuilders, customers: Number(node.customerCount || 0) };
      }

      function orgMetaText(node) {
        const stats = orgChildStats(node);
        const parts = [];
        if (node.kind === "root" || node.kind === "group" || node.kind === "shop") {
          if (stats.shops) parts.push(`${stats.shops} 店家`);
          if (stats.cobuilders) parts.push(`${stats.cobuilders} 共建`);
        }
        if (node.kind !== "customer") parts.push(`${Number(stats.customers || 0).toLocaleString("zh-CN")} 客户`);
        return parts.join(" · ");
      }

      function renderOrgTreeRow(node, expanded, query) {
        const hasChildren = (node.children || []).length > 0;
        const isExpanded = hasChildren && expanded.has(node.key);
        const match = query && orgNodeMatches(node, query);
        const toggle = hasChildren
          ? `<button class="org-tree-toggle" type="button" data-org-toggle="${escapeHtml(node.key)}" aria-expanded="${isExpanded}" aria-label="${isExpanded ? "收起" : "展开"}">${isExpanded ? "−" : "+"}</button>`
          : `<span class="org-tree-toggle org-tree-toggle-leaf" aria-hidden="true"></span>`;
        const phone = node.phone ? `<span class="org-tree-phone">${escapeHtml(node.phone)}</span>` : "";
        const meta = orgMetaText(node);
        const childrenHtml = isExpanded
          ? `<ul class="org-tree-children">${node.children.map((child) => renderOrgTreeRow(child, expanded, query)).join("")}</ul>`
          : "";
        return `
          <li class="org-tree-node org-tree-${escapeHtml(node.kind)}${match ? " is-match" : ""}">
            <div class="org-tree-row">
              ${toggle}
              <span class="org-tree-name">${escapeHtml(node.name)}</span>
              ${phone}
              <span class="identity-pill org-tree-pill org-tree-pill-${escapeHtml(node.kind)}">${escapeHtml(orgKindLabel(node))}</span>
              ${meta ? `<span class="org-tree-meta">${escapeHtml(meta)}</span>` : ""}
            </div>
            ${childrenHtml}
          </li>
        `;
      }

      function renderOrgTreeSyncBadge(board, emptyText = "待同步") {
        const hint = $("orgTreeHint");
        if (!hint) return;
        const summary = hint.querySelector(".reconciliation-range-summary");
        const summaryHtml = summary
          ? summary.outerHTML
          : `<span class="reconciliation-range-summary">按有效客户关系生成，根节点为恒奕平台商城。</span>`;
        const text = salesLatestSyncText(board, emptyText);
        hint.innerHTML = `<span class="latest-record-indicator sales-sync-badge" id="orgTreeSyncBadge"><span>数据截止</span><strong>${escapeHtml(text)}</strong></span>${summaryHtml}`;
      }

      function renderOrgTreeLoading() {
        renderOrgTreeSyncBadge(state.orgTree, "读取中");
        $("orgTreeMetrics").innerHTML = Array.from({ length: 4 }, loadingMetric).join("");
        $("orgTreeNotice").innerHTML = "";
        $("orgTreeBody").innerHTML = loadingState("组织关系加载中", "正在根据有效客户关系生成树状图");
      }

      function renderOrgTree(board) {
        state.orgTree = board;
        const query = String(state.orgQuery || "").trim().toLowerCase();
        const filtered = board?.root ? (query ? filterOrgNode(board.root, query) : board.root) : null;
        if (query) {
          if (state.orgSearchApplied !== query && filtered) {
            const keys = new Set();
            collectOrgSearchExpanded(filtered, query, [], keys);
            state.orgExpanded = keys;
            state.orgSearchApplied = query;
          }
        } else if (state.orgSearchApplied) {
          state.orgExpanded = defaultOrgExpanded(board?.root);
          state.orgSearchApplied = "";
        } else if (state.orgExpanded.size === 0 && board?.root) {
          state.orgExpanded = defaultOrgExpanded(board.root);
        }
        const summary = board?.summary || { shops: 0, cobuilders: 0, customers: 0, unattachedCobuilders: 0 };
        $("orgTreeMetrics").innerHTML = [
          metric("店家", `${Number(summary.shops || 0).toLocaleString("zh-CN")} 个`),
          metric("共建", `${Number(summary.cobuilders || 0).toLocaleString("zh-CN")} 个`),
          metric("有效客户", `${Number(summary.customers || 0).toLocaleString("zh-CN")} 人`),
          metric("未挂靠共建", `${Number(summary.unattachedCobuilders || 0).toLocaleString("zh-CN")} 个`)
        ].join("");
        renderOrgTreeSyncBadge(board);
        if (!filtered) {
          $("orgTreeBody").innerHTML = `<div class="empty">${query ? "没有匹配的组织节点" : "暂无有效客户关系"}</div>`;
          return;
        }
        $("orgTreeBody").innerHTML = `<ul class="org-tree">${renderOrgTreeRow(filtered, state.orgExpanded, query)}</ul>`;
      }

      function renderSalesLoading() {
        syncSalesViewUi();
        syncSalesExportBtn(false);
        renderSalesSyncBadge(state.salesAnalysis, "读取中");
        $("salesMetrics").innerHTML = "";
        if ($("salesPager")) $("salesPager").innerHTML = "";
        ["salesShopFoot", "salesCobuilderFoot", "salesCourseFoot", "salesOrdersFoot"].forEach((id) => {
          if ($(id)) $(id).innerHTML = "";
        });
        $("salesRows").innerHTML = `<tr><td colspan="11">${loadingState("销售分析加载中", "正在按店家和套餐名称汇总本地水单")}</td></tr>`;
        $("salesCobuilderRows").innerHTML = `<tr><td colspan="10">${loadingState("共建视角加载中", "正在按共建和套餐名称汇总卖出与自购")}</td></tr>`;
        $("salesCourseRows").innerHTML = `<tr><td colspan="5">${loadingState("套餐视角加载中", "正在按套餐名称汇总销售数量和金额")}</td></tr>`;
        $("salesOrdersRows").innerHTML = `<tr><td colspan="10">${loadingState("订单加载中", "正在列出套餐订单")}</td></tr>`;
      }

      function renderSalesAnalysis(board) {
        state.salesAnalysis = board;
        if (board.filters) {
          state.salesFilters = {
            beginDate: board.filters.beginDate || state.salesFilters.beginDate,
            endDate: board.filters.endDate || state.salesFilters.endDate,
            courseNames: normalizeCourseNames(board.filters),
            keyword: board.filters.keyword || "",
            role: board.filters.role || "",
            shopKeyword: board.filters.shopKeyword || "",
            cobuilderKeyword: board.filters.cobuilderKeyword || "",
            shopId: Number(board.filters.shopId || 0),
            personKey: board.filters.personKey || "",
            unmatched: Boolean(board.filters.unmatched),
            memberHandset: board.filters.memberHandset || ""
          };
          $("salesBeginDateInput").value = state.salesFilters.beginDate;
          $("salesEndDateInput").value = state.salesFilters.endDate;
          $("salesKeywordInput").value = state.salesFilters.keyword;
          $("salesRoleInput").value = state.salesFilters.role;
          $("salesShopKeywordInput").value = state.salesFilters.shopKeyword;
          $("salesCobuilderKeywordInput").value = state.salesFilters.cobuilderKeyword;
        }
        syncSalesViewUi();
        updateDatePresetState("sales-analysis");
        const courses = board.courses || [];
        renderSalesCoursePicker(courses, state.salesFilters.courseNames || []);
        const metrics = board.metrics || {};
        const isCobuilder = state.salesView === "cobuilder";
        const isCourse = state.salesView === "course";
        const isOrders = state.salesView === "orders";
        const rows = sortedSalesRows(board.rows || []);
        syncSalesExportBtn(rows.length > 0);
        $("salesMetrics").innerHTML = "";
        $("salesNotice").innerHTML = "";
        const rangeText = `${state.salesFilters.beginDate} 至 ${state.salesFilters.endDate}`;
        const page = renderPager("salesPager", rows, state.salesPage, "sales");
        state.salesPage = page;
        const pagedRows = pageRows(rows, page);
        const startNo = (page - 1) * state.pageSize;
        ["salesShopFoot", "salesCobuilderFoot", "salesCourseFoot", "salesOrdersFoot"].forEach((id) => {
          if ($(id)) $(id).innerHTML = "";
        });
        if (isOrders) {
          salesSummaryHint("净额", fenMoney(metrics.amount), `${rangeText} ｜ 共 ${Number(rows.length).toLocaleString("zh-CN")} 笔，按时间倒序展示`);
          if (!rows.length) {
            $("salesOrdersRows").innerHTML = '<tr><td colspan="10"><div class="empty">当前筛选没有订单</div></td></tr>';
          } else {
            $("salesOrdersRows").innerHTML = pagedRows.map((row, index) => `
              <tr>
                <td>${startNo + index + 1}</td>
                ${salesTextCell(row.orderDate, "date-time-column")}
                ${salesNamePhoneCell(row.memberName || "-", row.memberHandset)}
                ${salesTextCell(row.courseName || "-", "package-name-column")}
                ${salesTextCell(row.isRefund ? "退款" : "购买", "type-column")}
                ${salesAmountCell(row.amount)}
                ${salesPayCell(row.pays)}
                ${salesIdentityCell(row.role, row.roleLabel)}
                ${salesNamePhoneCell(row.cobuilderName, row.cobuilderPhone)}
                ${salesNamePhoneCell(row.shopName, row.shopPhone)}
              </tr>
            `).join("");
            $("salesOrdersFoot").innerHTML = salesTotalRow([
              `<td>合计</td>`,
              `<td colspan="4"><span>共 ${Number(rows.length).toLocaleString("zh-CN")} 笔</span></td>`,
              salesAmountCell(rows.reduce((sum, row) => sum + Number(row.amount || 0), 0)),
              `<td></td><td></td><td></td><td></td>`
            ]);
          }
        } else if (isCourse) {
          salesSummaryHint("销售金额", fenMoney(metrics.amount), `${rangeText} ｜ ${Number(metrics.courseCount || rows.length).toLocaleString("zh-CN")} 个套餐 ｜ 销售数量 ${Number(metrics.qty || 0).toLocaleString("zh-CN")}`);
          if (!rows.length) {
            $("salesCourseRows").innerHTML = '<tr><td colspan="5"><div class="empty">当前筛选没有套餐销售数据</div></td></tr>';
          } else {
            $("salesCourseRows").innerHTML = pagedRows.map((row, index) => `
              <tr>
                <td>${startNo + index + 1}</td>
                ${salesTextCell(row.courseName || "-", "package-name-column")}
                ${salesQtyCell(row.qty)}
                ${salesAmountCell(row.amount)}
                <td class="action-column"><button class="table-link" type="button" data-sales-course-orders="1" data-course-name="${escapeHtml(row.courseName || "")}">明细</button></td>
              </tr>
            `).join("");
            $("salesCourseFoot").innerHTML = salesTotalRow([
              `<td>合计</td>`,
              `<td></td>`,
              salesQtyCell(rows.reduce((sum, row) => sum + Number(row.qty || 0), 0)),
              salesAmountCell(rows.reduce((sum, row) => sum + Number(row.amount || 0), 0)),
              `<td></td>`
            ]);
          }
        } else if (!isCobuilder) {
          salesSummaryHint("净额", fenMoney(metrics.amount), `${rangeText} ｜ 共 ${Number(rows.length).toLocaleString("zh-CN")} 行`);
          if (!rows.length) {
            $("salesRows").innerHTML = '<tr><td colspan="12"><div class="empty">当前筛选没有店家套餐数据</div></td></tr>';
          } else {
            $("salesRows").innerHTML = pagedRows.map((row, index) => `
              <tr>
                <td>${startNo + index + 1}</td>
                ${salesNamePhoneCell(row.shopName, row.shopPhone)}
                ${salesTextCell(row.courseName, "package-name-column")}
                ${salesTextCell(row.self.qty, "qty-column")}
                ${salesAmountCell(row.self.amount)}
                ${salesTextCell(row.team.qty, "qty-column")}
                ${salesAmountCell(row.team.amount)}
                ${salesTextCell(row.purchase.qty, "qty-column")}
                ${salesAmountCell(row.purchase.amount)}
                ${salesTextCell(row.total.qty, "qty-column")}
                ${salesAmountCell(row.total.amount)}
                <td class="action-column"><button class="table-link" type="button" data-sales-people="1" data-shop-id="${row.shopId}" data-shop-name="${escapeHtml(row.shopName)}" data-shop-phone="${escapeHtml(row.shopPhone || "")}" data-shop-level-name="${escapeHtml(row.shopLevelName || "")}" data-course-name="${escapeHtml(row.courseName)}">明细</button></td>
              </tr>
            `).join("");
            const total = salesSumBuckets(rows, ["self", "team", "purchase", "total"]);
            $("salesShopFoot").innerHTML = salesTotalRow([
              `<td>合计</td>`,
              `<td></td><td></td>`,
              salesQtyCell(total.self.qty),
              salesAmountCell(total.self.amount),
              salesQtyCell(total.team.qty),
              salesAmountCell(total.team.amount),
              salesQtyCell(total.purchase.qty),
              salesAmountCell(total.purchase.amount),
              salesQtyCell(total.total.qty),
              salesAmountCell(total.total.amount),
              `<td></td>`
            ]);
          }
        } else {
          salesSummaryHint("合计", fenMoney(metrics.amount), `${rangeText} ｜ ${Number(metrics.cobuilderCount || 0).toLocaleString("zh-CN")} 人 ｜ 卖出 ${fenMoney(metrics.soldAmount)} ｜ 自购 ${fenMoney(metrics.purchaseAmount)}`);
          if (!rows.length) {
            $("salesCobuilderRows").innerHTML = '<tr><td colspan="11"><div class="empty">当前筛选没有共建套餐数据</div></td></tr>';
          } else {
            $("salesCobuilderRows").innerHTML = pagedRows.map((row, index) => `
              <tr>
                <td>${startNo + index + 1}</td>
                ${salesNamePhoneCell(row.cobuilderName, row.cobuilderPhone)}
                ${salesNamePhoneCell(row.parentName, row.parentPhone)}
                ${salesTextCell(row.courseName, "package-name-column")}
                ${salesTextCell(row.sold.qty, "qty-column")}
                ${salesAmountCell(row.sold.amount)}
                ${salesTextCell(row.purchase.qty, "qty-column")}
                ${salesAmountCell(row.purchase.amount)}
                ${salesTextCell(row.total.qty, "qty-column")}
                ${salesAmountCell(row.total.amount)}
                <td class="action-column"><button class="table-link" type="button" data-sales-cobuilder-orders="1" data-person-key="${escapeHtml(row.personKey)}" data-course-name="${escapeHtml(row.courseName)}" data-cobuilder-name="${escapeHtml(row.cobuilderName)}" data-cobuilder-phone="${escapeHtml(row.cobuilderPhone || "")}">明细</button></td>
              </tr>
            `).join("");
            const total = salesSumBuckets(rows, ["sold", "purchase", "total"]);
            $("salesCobuilderFoot").innerHTML = salesTotalRow([
              `<td>合计</td>`,
              `<td></td><td></td><td></td>`,
              salesQtyCell(total.sold.qty),
              salesAmountCell(total.sold.amount),
              salesQtyCell(total.purchase.qty),
              salesAmountCell(total.purchase.amount),
              salesQtyCell(total.total.qty),
              salesAmountCell(total.total.amount),
              `<td></td>`
            ]);
          }
        }
      }

      function salesSumBuckets(rows, keys) {
        return keys.reduce((result, key) => {
          result[key] = rows.reduce(
            (bucket, row) => ({
              qty: bucket.qty + Number(row[key]?.qty || 0),
              amount: bucket.amount + Number(row[key]?.amount || 0)
            }),
            { qty: 0, amount: 0 }
          );
          return result;
        }, {});
      }

      function salesQtyCell(value) {
        return `<td class="qty-column"><span>${Number(value || 0).toLocaleString("zh-CN")}</span></td>`;
      }

      function salesTotalRow(cells) {
        return `<tr class="sales-total-row">${cells.join("")}</tr>`;
      }

      function fenYuan(value) {
        return (Number(value || 0) / 100).toFixed(2);
      }

      function salesMetaTime(value) {
        if (!value) return "";
        if (typeof value === "string") return value;
        return value.lastSyncAt || value.value || value.updated_at || "";
      }

      function salesLastSyncAt(board) {
        const sync = board?.sync || {};
        return salesMetaTime(sync.lastSyncAt)
          || salesMetaTime(sync.orders)
          || salesMetaTime(sync.customers)
          || salesMetaTime(sync.partners)
          || salesMetaTime(sync.attributed)
          || salesMetaTime(board?.generatedAt)
          || "";
      }

      function salesLatestSyncText(board, emptyText = "待同步") {
        const formatted = formatReconciliationTime(salesLastSyncAt(board));
        return formatted && formatted !== "-" ? formatted : emptyText;
      }

      function salesSyncBadgeHtml(board, emptyText = "待同步") {
        const text = salesLatestSyncText(board, emptyText);
        return `<span class="latest-record-indicator sales-sync-badge" id="salesSyncBadge"><span>数据截止</span><strong>${escapeHtml(text)}</strong></span>`;
      }

      function renderSalesSyncBadge(board, emptyText = "待同步") {
        const hint = $("salesHint");
        if (!hint) return;
        const summary = hint.querySelector(".reconciliation-range-summary");
        const summaryHtml = summary
          ? summary.outerHTML
          : `<span class="reconciliation-range-summary">如需最新数据，请点击右上角「刷新数据」拉取。</span>`;
        hint.innerHTML = `${salesSyncBadgeHtml(board, emptyText)}${summaryHtml}`;
      }

      function salesSummaryHint(label, value, summary) {
        const hint = $("salesHint");
        if (!hint) return;
        hint.innerHTML = `${salesSyncBadgeHtml(state.salesAnalysis)}<span class="reconciliation-range-summary">${escapeHtml(`${label} ${value} ｜ ${summary}。如需最新数据，请点击右上角「刷新数据」拉取。`)}</span>`;
      }

      function salesTextCell(value, className = "") {
        const text = value === 0 || value ? String(value) : "-";
        return `<td class="${className}"><span title="${escapeHtml(text)}">${escapeHtml(text)}</span></td>`;
      }

      function salesAmountCell(amount) {
        const text = fenYuan(amount);
        return `<td class="amount-column processed-amount-column"><span>${escapeHtml(text)}</span></td>`;
      }

      function salesRoleLabel(role, fallback = "") {
        if (role === "shop_member") return "店家的客户";
        if (role === "shop_self_buy") return "店家自己购买";
        if (role === "cobuilder_member") return "共建的客户";
        if (role === "cobuilder_self_buy") return "共建自己购买";
        if (role === "cobuilder") return "共建";
        if (role === "unmatched") return "未归属";
        return fallback || role || "";
      }

      function salesIdentityCell(role, fallback = "") {
        const label = salesRoleLabel(role, fallback);
        const kind = role === "shop_member" || role === "shop_self_buy" || role === "cobuilder_member" || role === "cobuilder_self_buy" || role === "unmatched"
          ? role.replace(/_/g, "-")
          : "unmatched";
        return `<td class="role-column"><span class="identity-pill identity-${kind}" title="${escapeHtml(label)}">${escapeHtml(label)}</span></td>`;
      }

      function salesNamePhoneCell(name, phone) {
        const displayName = String(name || "").trim();
        const displayPhone = String(phone || "").trim();
        if (!displayName && !displayPhone) {
          return `<td class="person-column stacked-person-column"><span class="stacked-person"></span></td>`;
        }
        const title = [displayName, displayPhone].filter(Boolean).join(" ");
        const nameHtml = displayName ? `<span class="stacked-person-name">${escapeHtml(displayName)}</span>` : "";
        const phoneHtml = displayPhone ? `<span class="stacked-person-phone">${escapeHtml(displayPhone)}</span>` : "";
        return `<td class="person-column stacked-person-column"><span class="stacked-person" title="${escapeHtml(title)}">${nameHtml}${phoneHtml}</span></td>`;
      }

      function salesPayCell(pays) {
        const items = (pays || []).filter((item) => item && (item.name || item.amount));
        if (!items.length) return `<td class="pay-column"><span>-</span></td>`;
        const title = items.map((item) => `${item.name || ""} ${fenYuan(item.amount)}`.trim()).join("、");
        const lines = items.map((item) => `<span class="pay-line">${escapeHtml(`${item.name || ""} ${fenYuan(item.amount)}`.trim())}</span>`).join("");
        return `<td class="pay-column"><span class="pay-stack" title="${escapeHtml(title)}">${lines}</span></td>`;
      }

      function openSalesOverlay() {
        $("salesDetailOverlay").classList.add("active");
        $("salesDetailOverlay").setAttribute("aria-hidden", "false");
      }

      function closeSalesOverlay() {
        $("salesDetailOverlay").classList.remove("active");
        $("salesDetailOverlay").setAttribute("aria-hidden", "true");
      }

      function salesOrderDetailTitle() {
        if (state.salesDetail.unmatched) return `${state.salesDetail.shopName || "未归属"}订单`;
        if (state.salesDetail.cobuilderName) return `${state.salesDetail.cobuilderName}订单`;
        if (state.salesDetail.shopName) return `${state.salesDetail.shopName}订单`;
        return "订单明细";
      }

      function renderSalesOrders() {
        const orders = state.salesDetail.orders || [];
        const rangeText = `${state.salesFilters.beginDate} 至 ${state.salesFilters.endDate}`;
        $("salesDetailTitle").textContent = salesOrderDetailTitle();
        $("salesDetailSubtitle").textContent = `${state.salesDetail.courseName || "全部套餐"} ｜ ${rangeText} ｜ 共 ${Number(orders.length).toLocaleString("zh-CN")} 笔 ｜ 数据截止 ${salesLatestSyncText(state.salesAnalysis)}`;
        $("salesDetailBackBtn").hidden = true;
        $("salesDetailHead").innerHTML = `<tr><th>序号</th><th class="date-time-column">时间</th><th class="person-column stacked-person-column">会员</th><th class="package-name-column">套餐名称</th><th class="type-column">类型</th><th class="amount-column">折后金额</th><th class="pay-column">支付方式</th><th class="role-column">会员身份</th><th class="person-column stacked-person-column">所属共建</th><th class="person-column stacked-person-column">所属店家</th></tr>`;
        if (!orders.length) {
          $("salesDetailRows").innerHTML = '<tr><td colspan="10"><div class="empty">没有订单</div></td></tr>';
          return;
        }
        $("salesDetailRows").innerHTML = orders.map((row, index) => `
          <tr>
            <td>${index + 1}</td>
            ${salesTextCell(row.orderDate, "date-time-column")}
            ${salesNamePhoneCell(row.memberName || "-", row.memberHandset)}
            ${salesTextCell(row.courseName || "-", "package-name-column")}
            ${salesTextCell(row.isRefund ? "退款" : "购买", "type-column")}
            ${salesAmountCell(row.amount)}
            ${salesPayCell(row.pays)}
            ${salesIdentityCell(row.role, row.roleLabel)}
            ${salesNamePhoneCell(row.cobuilderName, row.cobuilderPhone)}
            ${salesNamePhoneCell(row.shopName, row.shopPhone)}
          </tr>
        `).join("");
      }

      function yuanNumber(value) {
        return (Number(value || 0) / 100).toFixed(2);
      }

      function exportSalesShopRows() {
        return sortedSalesRows(state.salesAnalysis?.rows || [], "shop").map((row, index) => ({
          序号: index + 1,
          店家: row.shopName || "",
          身份: row.shopLevelName || "",
          手机号: row.shopPhone || "",
          套餐名称: row.courseName || "",
          本人销售: row.self?.qty || 0,
          本人销售金额: yuanNumber(row.self?.amount),
          共建销售: row.team?.qty || 0,
          共建销售金额: yuanNumber(row.team?.amount),
          自购单量: row.purchase?.qty || 0,
          自购金额: yuanNumber(row.purchase?.amount),
          合计单量: row.total?.qty || 0,
          合计金额: yuanNumber(row.total?.amount)
        }));
      }

      function exportSalesOrderRows() {
        return (state.salesAnalysis?.rows || []).map((row, index) => ({
          序号: index + 1,
          时间: row.orderDate || "",
          会员: row.memberName || "",
          手机号: row.memberHandset || "",
          套餐名称: row.courseName || "",
          类型: row.isRefund ? "退款" : "购买",
          折后金额: yuanNumber(row.amount),
          支付方式: (row.pays || []).map((item) => `${item.name} ${yuanNumber(item.amount)}`).join("、") || "-",
          会员身份: salesRoleLabel(row.role, row.roleLabel),
          所属共建: row.cobuilderName || "",
          共建手机号: row.cobuilderPhone || "",
          所属店家: row.shopName || "",
          店家手机号: row.shopPhone || ""
        }));
      }

      function exportSalesCourseRows() {
        return sortedSalesRows(state.salesAnalysis?.rows || [], "course").map((row, index) => ({
          序号: index + 1,
          套餐名称: row.courseName || "",
          销售数量: row.qty || 0,
          销售金额: yuanNumber(row.amount)
        }));
      }

      function exportSalesCobuilderRows() {
        return sortedSalesRows(state.salesAnalysis?.rows || [], "cobuilder").map((row, index) => ({
          序号: index + 1,
          共建: row.cobuilderName || "",
          共建手机号: row.cobuilderPhone || "",
          上级: row.parentName || "",
          上级手机号: row.parentPhone || "",
          套餐名称: row.courseName || "",
          卖出单量: row.sold?.qty || 0,
          卖出金额: yuanNumber(row.sold?.amount),
          自购单量: row.purchase?.qty || 0,
          自购金额: yuanNumber(row.purchase?.amount),
          合计单量: row.total?.qty || 0,
          合计金额: yuanNumber(row.total?.amount)
        }));
      }

      function exportSalesDetailRows() {
        return (state.salesDetail.orders || []).map((row, index) => ({
          序号: index + 1,
          时间: row.orderDate || "",
          会员: row.memberName || "",
          手机号: row.memberHandset || "",
          套餐名称: row.courseName || "",
          类型: row.isRefund ? "退款" : "购买",
          折后金额: yuanNumber(row.amount),
          支付方式: (row.pays || []).map((item) => `${item.name} ${yuanNumber(item.amount)}`).join("、") || "-",
          会员身份: salesRoleLabel(row.role, row.roleLabel),
          所属共建: row.cobuilderName || "",
          共建手机号: row.cobuilderPhone || "",
          所属店家: row.shopName || "",
          店家手机号: row.shopPhone || ""
        }));
      }

      function openSalesOrderView({
        personKey = "",
        unmatched = false,
        courseName = "",
        shopId = 0,
        shopKeyword = "",
        cobuilderKeyword = "",
        memberHandset = ""
      } = {}) {
        state.salesView = "orders";
        state.salesPage = 1;
        state.activePage = "sales-analysis";
        state.navExpandedGroup = "sales-analysis";
        state.salesFilters = {
          ...state.salesFilters,
          courseNames: courseName ? [courseName] : state.salesFilters.courseNames || [],
          role: unmatched ? "unmatched" : "",
          shopKeyword: shopKeyword || "",
          cobuilderKeyword: cobuilderKeyword || "",
          shopId: unmatched ? 0 : Number(shopId || 0),
          personKey: personKey || "",
          unmatched: !!unmatched,
          memberHandset: memberHandset || ""
        };
        renderShell();
        syncSalesViewUi();
        refresh();
      }

      function reconciliationSourceLabel(sourceType) {
        if (sourceType === "redemption") return "核销原表";
        if (sourceType === "processed") return "处理后的核销表";
        return "销售原表";
      }

      function reconciliationStatusLabel(status) {
        const labels = {
          success: "成功",
          partial_conflict: "部分冲突",
          validation_failed: "校验失败",
          importing: "导入中"
        };
        return labels[status] || status || "未知";
      }

      function formatReconciliationTime(value) {
        if (!value) return "-";
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("zh-CN", { hour12: false });
      }

      function escapeCell(value) {
        if (value === null || value === undefined || value === "") return "-";
        return escapeHtml(String(value));
      }

      function isProcessedAmountHeader(header) {
        return ["真实抵扣金额", "微信付", "积分付"].includes(String(header || "").trim());
      }

      function reconciliationColumnClasses(header, isProcessed = false) {
        const normalizedHeader = String(header || "").trim();
        const classes = [];
        if (["套餐名称", "疗程卡名称", "套餐信息"].includes(normalizedHeader)) {
          classes.push("package-name-column");
        }
        if (/(项目|商品|服务)/.test(normalizedHeader)) classes.push("description-column");
        if (/(客户|会员|团长|员工)/.test(normalizedHeader)) classes.push("person-column");
        if (/(时间|日期)/.test(normalizedHeader)) classes.push("date-time-column");
        if (/(水单号|套餐卡号|疗程卡号|卡号|编号)/.test(normalizedHeader)) classes.push("code-column");
        if (/(金额|付款|支付|抵扣|售价|实收|微信付|积分付)/.test(normalizedHeader)) {
          classes.push("amount-column");
        }
        if (isProcessed && isProcessedAmountHeader(normalizedHeader)) classes.push("processed-amount-column");
        return classes;
      }

      function reconciliationHeaderCell(header, isProcessed = false) {
        const classes = reconciliationColumnClasses(header, isProcessed);
        return `<th class="${classes.join(" ")}">${escapeCell(header)}</th>`;
      }

      function reconciliationDataCell(header, value, isProcessed = false) {
        const escaped = escapeCell(value);
        const classes = reconciliationColumnClasses(header, isProcessed);
        return `<td class="${classes.join(" ")}" title="${escaped}"><span>${escaped}</span></td>`;
      }

      function reconciliationDisplayColumns(headers, isProcessed = false) {
        const columns = headers.map((header) => ({ type: "data", header }));
        if (!isProcessed) return columns;
        const anomalyIndex = columns.findIndex((column) => column.header === "异常");
        columns.splice(anomalyIndex >= 0 ? anomalyIndex + 1 : 0, 0, { type: "process-status" });
        return columns;
      }

      function renderReconciliationLoading() {
        $("reconciliationMetrics").innerHTML = Array.from({ length: 4 }, loadingMetric).join("");
        $("reconciliationHead").innerHTML = "";
        $("reconciliationRows").innerHTML = `<tr><td>${loadingState("原表数据加载中", "正在读取已持久化的销售与核销数据")}</td></tr>`;
        $("reconciliationPager").innerHTML = "";
        $("reconciliationBatchRows").innerHTML = `<tr><td colspan="8">${loadingState("导入批次加载中", "正在读取最近导入记录")}</td></tr>`;
      }

      function renderImportCard(sourceType, summary) {
        const prefix = sourceType === "sales" ? "sales" : "redemption";
        const label = reconciliationSourceLabel(sourceType);
        const initialized = Boolean(summary?.initialized);
        const statusElement = $(`${prefix}ImportStatus`);
        statusElement.textContent = initialized ? "历史已导入" : "待导入";
        statusElement.classList.toggle("ready", initialized);
        $(`${prefix}ImportSummary`).textContent = initialized
          ? `已保存 ${Number(summary.count || 0).toLocaleString("zh-CN")} 条，最新日期 ${summary.cursorDate || "未识别"}`
          : `首次请上传完整历史${label.replace("原表", "")} Excel`;
        $(`${prefix}ImportBtn`).textContent = initialized ? `补充导入${label}` : `导入全历史${label}`;
      }

      function renderReconciliationControls() {
        const sourceType = state.reconciliationSource;
        const isProcessed = sourceType === "processed";
        $("salesImportForm").hidden = sourceType !== "sales";
        $("redemptionImportForm").hidden = sourceType !== "redemption";
        $("processedExportBtn").hidden = !isProcessed;
        $("reconciliationDateLabel").textContent = sourceType === "sales" ? "销售时间" : "核销时间";
        $("reconciliationBeginDateInput").setAttribute("aria-label", sourceType === "sales" ? "销售开始日期" : "核销开始日期");
        $("reconciliationEndDateInput").setAttribute("aria-label", sourceType === "sales" ? "销售结束日期" : "核销结束日期");
        $("reconciliationAnomalyOnlyFilter").hidden = !isProcessed;
        $("reconciliationBillNoInput").placeholder = "水单号";
        $("reconciliationCardNoInput").placeholder = isProcessed ? "卡号" : "卡号（支持部分内容）";
        $("reconciliationBeginDateInput").value = state.reconciliationFilters.beginDate;
        $("reconciliationEndDateInput").value = state.reconciliationFilters.endDate;
        $("reconciliationBillNoInput").value = state.reconciliationFilters.billNo;
        $("reconciliationCardNoInput").value = state.reconciliationFilters.cardNo;
        $("reconciliationAnomalyOnlyInput").checked = state.reconciliationStatus === "anomaly";
        updateDatePresetState("reconciliation");
      }

      function renderReconciliationNavigation() {
        document.querySelectorAll("[data-reconciliation-source]").forEach((button) => {
          const isActive = state.activePage === "reconciliation"
            && button.dataset.reconciliationSource === state.reconciliationSource;
          button.classList.toggle("active", isActive);
          button.setAttribute("aria-current", isActive ? "page" : "false");
        });
      }

      function renderSalesNavigation() {
        document.querySelectorAll("[data-sales-view]").forEach((button) => {
          const isActive = state.activePage === "sales-analysis"
            && button.dataset.salesView === state.salesView;
          button.classList.toggle("active", isActive);
          button.setAttribute("aria-current", isActive ? "page" : "false");
        });
      }

      function reconciliationRangeLabel(filters = {}) {
        const beginDate = filters.beginDate || "";
        const endDate = filters.endDate || "";
        if (beginDate && endDate) return `${beginDate} 至 ${endDate}`;
        if (beginDate) return `${beginDate} 起`;
        if (endDate) return `${endDate} 前`;
        return "全部时间";
      }

      function reconciliationLatestRecordAt(board, sourceType) {
        if (sourceType === "processed") {
          return board?.processed?.latestRecordAt || board?.redemption?.latestRecordAt || "";
        }
        return board?.[sourceType]?.latestRecordAt || "";
      }

      function renderReconciliationStatus(board) {
        state.reconciliation = board;
        const sales = board.sales || {};
        const redemption = board.redemption || {};
        const processed = board.processed || {};
        $("reconciliationMetrics").innerHTML = [
          metric("销售原表", `${Number(sales.count || 0).toLocaleString("zh-CN")} 条`),
          metric("销售最新日期", sales.cursorDate || "待识别"),
          metric("核销原表", `${Number(redemption.count || 0).toLocaleString("zh-CN")} 条`),
          metric("核销最新日期", redemption.cursorDate || "待识别"),
          metric("处理成功", `${Number(processed.successCount || 0).toLocaleString("zh-CN")} 条`),
          metric("异常", `${Number(processed.anomalyCount || 0).toLocaleString("zh-CN")} 条`)
        ].join("");
        renderImportCard("sales", sales);
        renderImportCard("redemption", redemption);
        $("reconciliationNotice").innerHTML = board.initialized
          ? `<div class="notice">两张历史原表已完成初始化。系统会按套餐卡号增量生成处理后的核销表：980 按 10 次、399 按 2 次、其他按 1 次拆出单次金额；核销项目为一次性多次（如 *2）时仍保留一行，金额按本次次数合计。已成功且金额正确的记录不会重复计算。</div>`
          : `<div class="notice">请分别上传完整历史销售表和完整历史核销表。两张表都成功导入后，才算完成历史数据初始化。</div>`;
        renderReconciliationBatches();
      }

      function renderReconciliationBatches() {
        const summaryKey = state.reconciliationSource === "processed" ? "redemption" : state.reconciliationSource;
        const summary = state.reconciliation?.[summaryKey] || {};
        const batches = summary.batches || [];
        if (batches.length === 0) {
          $("reconciliationBatchRows").innerHTML = '<tr><td colspan="8"><div class="empty">暂无导入批次</div></td></tr>';
          return;
        }
        $("reconciliationBatchRows").innerHTML = batches.map((batch) => `
          <tr>
            <td>${escapeCell(batch.originalFilename)}</td>
            <td>${batch.batchType === "full" ? "历史全量" : "增量"}</td>
            <td>${escapeCell(reconciliationStatusLabel(batch.status))}</td>
            <td>${Number(batch.rowCount || 0)}</td>
            <td>${Number(batch.insertedCount || 0)}</td>
            <td>${Number(batch.duplicateCount || 0)}</td>
            <td>${Number(batch.conflictCount || 0)}</td>
            <td>${escapeCell(formatReconciliationTime(batch.completedAt || batch.createdAt))}</td>
          </tr>
        `).join("");
      }

      function renderReconciliationRecords(data) {
        state.reconciliationRecords = data;
        const label = reconciliationSourceLabel(state.reconciliationSource);
        const isProcessed = state.reconciliationSource === "processed";
        const processedSummary = state.reconciliation?.processed || {};
        if (data.filters) {
          state.reconciliationFilters = {
            beginDate: data.filters.beginDate || "",
            endDate: data.filters.endDate || "",
            billNo: data.filters.billNo || "",
            cardNo: data.filters.cardNo || ""
          };
          if (isProcessed) state.reconciliationStatus = data.filters.status || "all";
        }
        const reconciliationStatusLabels = {
          all: "全部记录",
          anomaly: "仅异常",
          normal: "仅正常"
        };
        const latestRecordAt = reconciliationLatestRecordAt(state.reconciliation, state.reconciliationSource);
        $("reconciliationTableTitle").textContent = label;
        const identifierSummary = [
          state.reconciliationFilters.billNo ? `水单号“${state.reconciliationFilters.billNo}”` : "",
          state.reconciliationFilters.cardNo ? `卡号“${state.reconciliationFilters.cardNo}”` : ""
        ].filter(Boolean).join("，");
        const rangeSummary = isProcessed
          ? `${reconciliationRangeLabel(state.reconciliationFilters)}${identifierSummary ? ` ｜ ${identifierSummary}` : ""} ｜ ${reconciliationStatusLabels[state.reconciliationStatus] || reconciliationStatusLabels.all} ${Number(data.total || 0).toLocaleString("zh-CN")} 条；全部记录中异常 ${Number(processedSummary.anomalyCount || 0).toLocaleString("zh-CN")} 条`
          : `${reconciliationRangeLabel(state.reconciliationFilters)}${identifierSummary ? ` ｜ ${identifierSummary}` : ""} ｜ 共 ${Number(data.total || 0).toLocaleString("zh-CN")} 条，按业务日期倒序展示`;
        $("reconciliationTableHint").innerHTML = `
          <span class="latest-record-indicator">
            <span>最新记录</span>
            <strong>${escapeCell(latestRecordAt || "待导入")}</strong>
          </span>
          <span class="reconciliation-range-summary">${escapeHtml(rangeSummary)}</span>
        `;
        renderReconciliationControls();
        renderReconciliationNavigation();

        const headers = (data.headers || []).length
          ? data.headers
          : [...new Set((data.rows || []).flatMap((row) => Object.keys(row.data || {})))];
        const displayColumns = reconciliationDisplayColumns(headers, isProcessed);
        $("reconciliationHead").innerHTML = `<tr><th>序号</th>${displayColumns.map((column) => column.type === "process-status"
          ? '<th class="process-status-column">处理状态</th>'
          : reconciliationHeaderCell(column.header, isProcessed)).join("")}</tr>`;
        if (!(data.rows || []).length) {
          $("reconciliationRows").innerHTML = `<tr><td colspan="${Math.max(1, displayColumns.length + 1)}"><div class="empty">暂无${label}数据</div></td></tr>`;
        } else {
          $("reconciliationRows").innerHTML = data.rows.map((row, index) => {
            const anomalyReason = String(row.data?.["异常"] || row.errorReason || "").trim();
            const hasRecordedAnomaly = Boolean(String(row.data?.["异常"] || "").trim());
            const processStateClass = hasRecordedAnomaly ? "failed" : row.processStatus;
            const processStateLabel = hasRecordedAnomaly || row.processStatus === "failed"
              ? "异常"
              : row.processStatus === "success" ? "已处理" : "待匹配";
            return `
              <tr>
                <td>${(data.page - 1) * data.pageSize + index + 1}</td>
                ${displayColumns.map((column) => column.type === "process-status"
                  ? `<td class="process-status-column" title="${escapeCell(anomalyReason)}"><span class="process-state ${escapeCell(processStateClass)}">${processStateLabel}</span></td>`
                  : reconciliationDataCell(column.header, row.data?.[column.header], isProcessed)).join("")}
              </tr>
            `;
          }).join("");
        }
        $("reconciliationPager").innerHTML = data.total > data.pageSize
          ? pagerHtml("reconciliation", data.page, data.totalPages, data.total)
          : "";
        renderReconciliationBatches();
      }

      function reconciliationRecordsPath() {
        const params = new URLSearchParams({
          type: state.reconciliationSource,
          page: String(state.reconciliationPage),
          page_size: String(state.pageSize)
        });
        if (state.reconciliationQuery) params.set("query", state.reconciliationQuery);
        if (state.reconciliationFilters.beginDate) {
          params.set("begin_date", state.reconciliationFilters.beginDate);
        }
        if (state.reconciliationFilters.endDate) {
          params.set("end_date", state.reconciliationFilters.endDate);
        }
        if (state.reconciliationFilters.billNo) {
          params.set("bill_no", state.reconciliationFilters.billNo);
        }
        if (state.reconciliationFilters.cardNo) {
          params.set("card_no", state.reconciliationFilters.cardNo);
        }
        if (state.reconciliationSource === "processed") {
          if (state.reconciliationStatus !== "all") {
            params.set("status", state.reconciliationStatus);
          }
        }
        return state.reconciliationSource === "processed"
          ? `/api/reconciliation/processed/records?${params}`
          : `/api/reconciliation/records?${params}`;
      }

      async function refreshReconciliation({ loading = true } = {}) {
        if (loading) renderReconciliationLoading();
        const [board, records] = await Promise.all([
          fetchJson("/api/reconciliation/status"),
          fetchJson(reconciliationRecordsPath())
        ]);
        renderReconciliationStatus(board);
        renderReconciliationRecords(records);
      }

      async function uploadReconciliationFile(sourceType) {
        const prefix = sourceType === "sales" ? "sales" : "redemption";
        const input = $(`${prefix}FileInput`);
        const button = $(`${prefix}ImportBtn`);
        const resultElement = $(`${prefix}ImportResult`);
        const file = input.files?.[0];
        if (!file) {
          resultElement.className = "import-result failed";
          resultElement.textContent = "请先选择 Excel 文件。";
          return;
        }
        button.disabled = true;
        button.textContent = "正在校验并导入";
        resultElement.className = "import-result";
        resultElement.textContent = "正在校验表头、水单号和重复记录，请勿关闭页面。";
        try {
          const body = new FormData();
          body.append("file", file);
          const response = await fetch(appUrl(`/api/reconciliation/import?type=${encodeURIComponent(sourceType)}`), {
            method: "POST",
            body
          });
          if (response.status === 401) {
            location.href = appUrl("/login");
            return;
          }
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.error || "导入失败");
          const batch = payload.batch || {};
          resultElement.className = "import-result success";
          resultElement.textContent = payload.duplicateFile
            ? payload.message
            : `${payload.message} 原始 ${batch.rowCount || 0} 条，新增 ${batch.insertedCount || 0} 条，重复 ${batch.duplicateCount || 0} 条，冲突 ${batch.conflictCount || 0} 条。`;
          input.value = "";
          state.reconciliationPage = 1;
          await refreshReconciliation({ loading: false });
        } catch (error) {
          resultElement.className = "import-result failed";
          resultElement.textContent = error.message || "导入失败";
        } finally {
          button.disabled = false;
          renderImportCard(sourceType, state.reconciliation?.[sourceType] || {});
        }
      }

      async function loadOrderReconciliation({ force = false } = {}) {
        if (state.orderReconciliationLoaded && !force) return;
        const frame = $("orderReconciliationFrame");
        const loading = $("orderReconciliationLoading");
        loading.className = "order-reconciliation-loading";
        loading.innerHTML = `
          <div class="loading-spinner" aria-hidden="true"></div>
          <strong>正在加载订单对账报表</strong>
          <span>正在安全获取看板访问凭证</span>
        `;
        loading.hidden = false;
        try {
          const result = await fetchJson("/api/order-reconciliation/embed");
          frame.addEventListener("load", () => {
            loading.hidden = true;
            frame.hidden = false;
          }, { once: true });
          frame.src = result.url;
          state.orderReconciliationLoaded = true;
        } catch (error) {
          state.orderReconciliationLoaded = false;
          frame.hidden = true;
          loading.className = "order-reconciliation-loading failed";
          loading.innerHTML = `
            <strong>订单对账报表加载失败</strong>
            <span>${escapeHtml(error.message || error)}</span>
          `;
        }
      }

      function renderShell() {
        const isCompactReport = ["reconciliation", "order-reconciliation", "sales-analysis", "org-tree"].includes(state.activePage);
        document.querySelector(".app")?.classList.toggle("report-layout", isCompactReport);
        $("refreshBtn").hidden = false;
        document.querySelectorAll(".page-tab").forEach((button) => {
          button.classList.toggle("active", button.dataset.page === state.activePage);
        });
        document.querySelectorAll("[data-nav-group]").forEach((group) => {
          const isExpanded = group.dataset.navAlwaysExpanded === "1"
            || group.dataset.navGroup === state.activePage
            || group.dataset.navGroup === state.navExpandedGroup;
          group.classList.toggle("expanded", isExpanded);
          group.querySelector(".nav-parent")?.setAttribute("aria-expanded", String(isExpanded));
          const submenu = group.querySelector(".nav-submenu");
          if (submenu) submenu.hidden = !isExpanded;
        });
        document.querySelectorAll(".page").forEach((page) => {
          page.classList.toggle("active", page.id === `page-${state.activePage}`);
        });
        renderInnerTabs();
        renderReconciliationNavigation();
        renderSalesNavigation();
        const titles = {
          groupbuy: "恒奕美源拼团订单看板",
          binding: "恒奕美源绑定数据看板",
          reconciliation: "恒奕美源团购核销",
          "order-reconciliation": "恒奕美源订单对账",
          "sales-analysis": "恒奕美源销售分析",
          "org-tree": "恒奕美源组织关系图"
        };
        $("pageTitle").textContent = titles[state.activePage] || titles.groupbuy;
        if (state.activePage === "reconciliation") {
          $("subtitle").textContent = state.reconciliation?.initialized
            ? "历史销售表与核销表已完成初始化"
            : "请先手动导入完整历史销售表与核销表";
          return;
        }
        if (state.activePage === "order-reconciliation") {
          $("subtitle").textContent = "核对订单、支付与核销数据";
          return;
        }
        if (state.activePage === "sales-analysis") {
          const syncText = salesLatestSyncText(state.salesAnalysis);
          $("subtitle").textContent = state.salesAnalysis
            ? `数据截止：${syncText} ｜ 如需最新数据，请点右上角「刷新数据」`
            : "本地销售统计，同步后会显示数据截止时间";
          renderSalesSyncBadge(state.salesAnalysis);
          return;
        }
        if (state.activePage === "org-tree") {
          const syncText = salesLatestSyncText(state.orgTree);
          $("subtitle").textContent = state.orgTree
            ? `有效客户关系树 ｜ 根节点：恒奕平台商城 ｜ 数据截止：${syncText}`
            : "根据有效客户关系生成组织树，根节点为恒奕平台商城";
          renderOrgTreeSyncBadge(state.orgTree);
          return;
        }
        const board = state.activePage === "groupbuy" ? state.groupbuy : state.binding;
        const dateText = state.activePage === "binding" ? bindingRangeText(board) : board?.reportDate;
        $("subtitle").textContent = board
          ? `日期：${dateText} ｜ 统计截止：${board.generatedAtText}`
          : state.activePage === "binding" ? "正在读取绑定数据" : "正在读取本月拼团数据";
      }

      function renderInnerTabs() {
        document.querySelectorAll("[data-groupbuy-tab]").forEach((button) => {
          const isActive = state.activePage === "groupbuy" && button.dataset.groupbuyTab === state.groupbuyTab;
          button.classList.toggle("active", isActive);
          button.setAttribute("aria-current", isActive ? "page" : "false");
        });
        document.querySelectorAll(".tab-panel").forEach((panel) => {
          panel.classList.toggle("active", panel.id === `panel-${state.groupbuyTab}`);
        });
      }

      async function fetchJson(path) {
        const requestUrl = new URL(appUrl(path), location.origin);
        requestUrl.searchParams.set("_refresh", String(Date.now()));
        const response = await fetch(requestUrl.toString(), { cache: "no-store" });
        if (response.status === 401) {
          location.href = appUrl("/login");
          throw new Error("登录已过期，请重新登录。");
        }
        let data;
        try {
          data = await response.json();
        } catch {
          throw new Error("服务返回内容异常，请检查 Node 服务是否仍在运行。");
        }
        if (!response.ok) throw new Error(data.error || "读取失败");
        return data;
      }

      async function postJson(path) {
        const response = await fetch(appUrl(path), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}"
        });
        if (response.status === 401) {
          location.href = appUrl("/login");
          throw new Error("登录已过期，请重新登录。");
        }
        let data;
        try {
          data = await response.json();
        } catch {
          throw new Error("服务返回内容异常，请检查 Node 服务是否仍在运行。");
        }
        if (!response.ok) throw new Error(data.error || "同步失败");
        return data;
      }

      function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
      }

      let salesSyncFollowPromise = null;

      function salesSyncMessage(board, fallback = "同步中") {
        return board?.sync?.message || board?.message || fallback;
      }

      function isSalesSyncPage() {
        return state.activePage === "sales-analysis" || state.activePage === "org-tree";
      }

      function setSalesRefreshLock(locked) {
        const button = $("refreshBtn");
        if (!button) return;
        if (isSalesSyncPage()) {
          const busy = locked || state.salesSyncWatching;
          button.disabled = busy;
          button.textContent = busy ? "同步中" : "刷新数据";
          return;
        }
        if (!state.salesSyncWatching) {
          button.disabled = locked;
          button.textContent = locked ? "刷新中" : "刷新数据";
        }
      }

      async function followSalesSync(started = {}) {
        if (state.salesSyncWatching && salesSyncFollowPromise) return salesSyncFollowPromise;
        state.salesSyncWatching = true;
        setSalesRefreshLock(true);
        salesSyncFollowPromise = (async () => {
          const deadline = Date.now() + 15 * 60 * 1000;
          try {
            while (Date.now() < deadline) {
              const board =
                state.activePage === "org-tree"
                  ? await fetchJson("/api/org-tree")
                  : await fetchJson(salesApiPath());
              if (state.activePage === "org-tree") renderOrgTree(board);
              else if (state.activePage === "sales-analysis") renderSalesAnalysis(board);
              renderShell();
              setSalesRefreshLock(true);
              const message = salesSyncMessage(board, started.message || "后台同步中");
              if (state.activePage === "sales-analysis") {
                const hint = $("salesHint");
                if (hint) {
                  hint.innerHTML = `${salesSyncBadgeHtml(board, "同步中")}<span class="reconciliation-range-summary">${escapeHtml(message)}</span>`;
                }
              } else if (state.activePage === "org-tree") {
                const notice = $("orgTreeNotice");
                if (notice) notice.innerHTML = `<div class="hint">${escapeHtml(message)}</div>`;
              }
              if (!board?.sync?.running) {
                const lastError = board?.sync?.lastError;
                const errorText = typeof lastError === "string" ? lastError : lastError?.value || "";
                if (errorText) throw new Error(errorText);
                return board;
              }
              await sleep(2000);
            }
            throw new Error("后台仍在同步，请稍候，不要重复点击。完成后页面会自动更新。");
          } finally {
            state.salesSyncWatching = false;
            salesSyncFollowPromise = null;
            setSalesRefreshLock(false);
          }
        })();
        return salesSyncFollowPromise;
      }

      async function requestSalesSync() {
        if (state.salesSyncWatching) return salesSyncFollowPromise;
        setSalesRefreshLock(true);
        const started = await postJson("/api/sales-analysis/refresh");
        return followSalesSync(started);
      }

      function isGroupbuySessionError(message) {
        return /GROUPBUY_SESSION_TOKEN|session_token|授权.*过期|授权未配置|登录状态校验失败/.test(String(message || ""));
      }

      function renderSessionFix() {
        return `
          <div class="session-fix">
            <strong>拼团数据正在维护</strong>
            <div>拼团后台授权已失效，系统已停止展示旧数据。请联系管理员处理。</div>
            <div class="hint">绑定数据和已登录状态不受影响，恢复后刷新页面即可继续查看拼团数据。</div>
          </div>
        `;
      }

      function groupbuyApiPath() {
        const params = new URLSearchParams();
        if (state.groupbuyFilters.keyword) params.set("keyword", state.groupbuyFilters.keyword);
        if (state.groupbuyFilters.beginDate) params.set("begin_date", state.groupbuyFilters.beginDate);
        if (state.groupbuyFilters.endDate) params.set("end_date", state.groupbuyFilters.endDate);
        const query = params.toString();
        return query ? `/api/groupbuy?${query}` : "/api/groupbuy";
      }

      function bindingApiPath() {
        const params = new URLSearchParams();
        if (state.bindingFilters.beginDate) params.set("begin_date", state.bindingFilters.beginDate);
        if (state.bindingFilters.endDate) params.set("end_date", state.bindingFilters.endDate);
        const query = params.toString();
        return query ? `/api/binding?${query}` : "/api/binding";
      }

      async function refresh() {
        const button = $("refreshBtn");
        button.disabled = true;
        button.textContent = "刷新中";
        if (state.activePage === "groupbuy") {
          renderGroupbuyLoading();
        } else if (state.activePage === "binding") {
          renderBindingLoading();
        } else if (state.activePage === "sales-analysis") {
          renderSalesLoading();
        } else if (state.activePage === "org-tree") {
          renderOrgTreeLoading();
        } else {
          renderReconciliationLoading();
        }
        try {
          if (state.activePage === "groupbuy") {
            renderGroupbuy(await fetchJson(groupbuyApiPath()));
          } else if (state.activePage === "binding") {
            renderBinding(await fetchJson(bindingApiPath()));
          } else if (state.activePage === "sales-analysis") {
            const board = await fetchJson(salesApiPath());
            renderSalesAnalysis(board);
            if (board?.sync?.running) void followSalesSync(board.sync);
          } else if (state.activePage === "org-tree") {
            const board = await fetchJson("/api/org-tree");
            renderOrgTree(board);
            if (board?.sync?.running) void followSalesSync(board.sync);
          } else {
            await refreshReconciliation({ loading: false });
          }
          renderShell();
          if (state.salesSyncWatching) setSalesRefreshLock(true);
        } catch (error) {
          const isSessionError = isGroupbuySessionError(error.message || error);
          const message = isSessionError ? "拼团数据正在维护，请联系管理员处理。" : (error.message || error);
          const text = `<div class="error">${escapeHtml(message)}</div>`;
          if (state.activePage === "groupbuy") {
            const sessionFix = isSessionError ? renderSessionFix() : "";
            $("groupbuyNotice").innerHTML = sessionFix || text;
            $("spuRows").innerHTML = `<tr><td colspan="7">${text}</td></tr>`;
            $("successList").innerHTML = text;
            $("successPager").innerHTML = "";
            $("detailRows").innerHTML = text;
            $("detailPager").innerHTML = "";
            $("rankingRows").innerHTML = `<tr><td colspan="9">${text}</td></tr>`;
            $("rankingPager").innerHTML = "";
          } else if (state.activePage === "binding") {
            $("bindingNotice").innerHTML = text;
            $("bindingRows").innerHTML = `<tr><td colspan="5">${text}</td></tr>`;
            $("bindingPager").innerHTML = "";
          } else if (state.activePage === "sales-analysis") {
            const hint = $("salesHint");
            if (hint) {
              hint.innerHTML = `${salesSyncBadgeHtml(state.salesAnalysis)}<span class="reconciliation-range-summary">${escapeHtml(error.message || String(error))}</span>`;
            }
            $("salesRows").innerHTML = `<tr><td colspan="11">${text}</td></tr>`;
            $("salesCobuilderRows").innerHTML = `<tr><td colspan="10">${text}</td></tr>`;
            $("salesCourseRows").innerHTML = `<tr><td colspan="5">${text}</td></tr>`;
            $("salesOrdersRows").innerHTML = `<tr><td colspan="10">${text}</td></tr>`;
          } else if (state.activePage === "org-tree") {
            $("orgTreeNotice").innerHTML = text;
            $("orgTreeBody").innerHTML = text;
          } else {
            $("reconciliationNotice").innerHTML = text;
            $("reconciliationRows").innerHTML = `<tr><td>${text}</td></tr>`;
            $("reconciliationPager").innerHTML = "";
          }
        } finally {
          if (state.salesSyncWatching) setSalesRefreshLock(true);
          else {
            button.disabled = false;
            button.textContent = "刷新数据";
          }
        }
      }

      async function switchPage(page) {
        state.activePage = page;
        renderShell();
        if (isSalesSyncPage() && state.salesSyncWatching) setSalesRefreshLock(true);
        if (page === "order-reconciliation") {
          await loadOrderReconciliation();
          return;
        }
        if (
          (page === "groupbuy" && !state.groupbuy) ||
          (page === "binding" && !state.binding) ||
          (page === "reconciliation" && !state.reconciliation) ||
          (page === "sales-analysis" && !state.salesAnalysis) ||
          (page === "org-tree" && !state.orgTree)
        ) {
          await refresh();
        }
      }

      $("refreshBtn").addEventListener("click", async () => {
        if (state.activePage === "org-tree" || state.activePage === "sales-analysis") {
          if (state.salesSyncWatching) return;
          setSalesRefreshLock(true);
          if (state.activePage === "org-tree") renderOrgTreeLoading();
          else renderSalesLoading();
          try {
            await requestSalesSync();
            renderShell();
          } catch (error) {
            if (state.activePage === "org-tree") {
              const text = `<div class="error">${escapeHtml(error.message || error)}</div>`;
              $("orgTreeNotice").innerHTML = text;
              $("orgTreeBody").innerHTML = text;
            } else {
              const hint = $("salesHint");
              if (hint) {
                hint.innerHTML = `${salesSyncBadgeHtml(state.salesAnalysis)}<span class="reconciliation-range-summary">${escapeHtml(error.message || String(error))}</span>`;
              }
            }
          }
          return;
        }
        if (state.activePage !== "order-reconciliation") {
          await refresh();
          return;
        }
        const button = $("refreshBtn");
        button.disabled = true;
        button.textContent = "刷新中";
        await loadOrderReconciliation({ force: true });
        button.disabled = false;
        button.textContent = "刷新数据";
      });
      $("salesImportForm").addEventListener("submit", (event) => {
        event.preventDefault();
        uploadReconciliationFile("sales");
      });
      $("redemptionImportForm").addEventListener("submit", (event) => {
        event.preventDefault();
        uploadReconciliationFile("redemption");
      });
      $("reconciliationSearchBtn").addEventListener("click", () => {
        state.reconciliationQuery = "";
        let beginDate = $("reconciliationBeginDateInput").value;
        let endDate = $("reconciliationEndDateInput").value;
        if (beginDate && endDate && beginDate > endDate) {
          [beginDate, endDate] = [endDate, beginDate];
          $("reconciliationBeginDateInput").value = beginDate;
          $("reconciliationEndDateInput").value = endDate;
        }
        state.reconciliationFilters = {
          beginDate,
          endDate,
          billNo: $("reconciliationBillNoInput").value.trim(),
          cardNo: $("reconciliationCardNoInput").value.trim()
        };
        updateDatePresetState("reconciliation");
        state.reconciliationPage = 1;
        refreshReconciliation();
      });
      ["reconciliationBillNoInput", "reconciliationCardNoInput"].forEach((id) => {
        $(id).addEventListener("keydown", (event) => {
          if (event.key === "Enter") $("reconciliationSearchBtn").click();
        });
      });
      $("processedExportBtn").addEventListener("click", () => {
        if (!Number(state.reconciliationRecords?.total || 0)) {
          window.alert("当前查询没有可导出的数据。");
          return;
        }
        const params = new URLSearchParams();
        if (state.reconciliationFilters.beginDate) params.set("begin_date", state.reconciliationFilters.beginDate);
        if (state.reconciliationFilters.endDate) params.set("end_date", state.reconciliationFilters.endDate);
        if (state.reconciliationFilters.billNo) params.set("bill_no", state.reconciliationFilters.billNo);
        if (state.reconciliationFilters.cardNo) params.set("card_no", state.reconciliationFilters.cardNo);
        if (state.reconciliationStatus !== "all") params.set("status", state.reconciliationStatus);
        window.location.href = appUrl(`/api/reconciliation/processed/export?${params}`);
      });
      $("reconciliationAnomalyOnlyInput").addEventListener("change", (event) => {
        state.reconciliationStatus = event.target.checked ? "anomaly" : "all";
        state.reconciliationPage = 1;
        refreshReconciliation();
      });
      $("reconciliationResetDateBtn").addEventListener("click", () => {
        state.reconciliationFilters = {
          ...state.reconciliationFilters,
          beginDate: "",
          endDate: ""
        };
        $("reconciliationBeginDateInput").value = "";
        $("reconciliationEndDateInput").value = "";
        updateDatePresetState("reconciliation");
        state.reconciliationPage = 1;
        refreshReconciliation();
      });
      $("exportSuccessBtn").addEventListener("click", () => exportGroupbuyRows("success"));
      $("exportPendingBtn").addEventListener("click", () => exportGroupbuyRows("pending"));
      $("exportRankingBtn").addEventListener("click", () => exportGroupbuyRows("ranking"));
      $("exportRankingDetailBtn").addEventListener("click", () => exportGroupbuyRows("rankingDetails"));
      $("closeOrderDetailBtn").addEventListener("click", closeOrderDetails);
      $("orderDetailOverlay").addEventListener("click", (event) => {
        if (event.target === $("orderDetailOverlay")) closeOrderDetails();
      });
      $("orderDetailSearchInput").addEventListener("input", (event) => {
        state.orderDetail.query = event.target.value;
        renderOrderDetails();
      });
      $("exportOrderDetailBtn").addEventListener("click", () => {
        downloadExcel("恒奕美源拼团", "客户明细", exportOrderDetailRows());
      });
      $("searchInput").addEventListener("input", (event) => {
        state.groupbuyQuery = event.target.value;
        state.pendingPage = 1;
        renderPendingDetail();
      });
      $("productSearchInput").addEventListener("keydown", (event) => {
        if (event.key === "Enter") $("applyGroupbuyFilterBtn").click();
      });
      $("applyGroupbuyFilterBtn").addEventListener("click", () => {
        const beginDate = $("beginDateInput").value;
        const endDate = $("endDateInput").value;
        if (!validateQueryRange(beginDate, endDate)) return;
        state.groupbuyFilters = {
          keyword: $("productSearchInput").value.trim(),
          beginDate,
          endDate
        };
        state.successPage = 1;
        state.pendingPage = 1;
        state.rankingPage = 1;
        refresh();
      });
      $("applyBindingFilterBtn").addEventListener("click", () => {
        const beginDate = $("bindingBeginDateInput").value;
        const endDate = $("bindingEndDateInput").value;
        if (!validateQueryRange(beginDate, endDate)) return;
        state.bindingFilters = {
          beginDate,
          endDate
        };
        state.bindingSort = "range";
        state.bindingPage = 1;
        refresh();
      });
      $("applySalesFilterBtn").addEventListener("click", () => {
        state.salesPage = 1;
        state.salesFilters = {
          beginDate: $("salesBeginDateInput").value,
          endDate: $("salesEndDateInput").value,
          courseNames: selectedCourseNames(),
          keyword: $("salesKeywordInput").value.trim(),
          role: $("salesRoleInput").value,
          shopKeyword: $("salesShopKeywordInput").value.trim(),
          cobuilderKeyword: $("salesCobuilderKeywordInput").value.trim(),
          shopId: 0,
          personKey: "",
          unmatched: false,
          memberHandset: ""
        };
        setSalesCourseMenuOpen(false);
        refresh();
      });
      $("salesCoursePickerBtn").addEventListener("click", (event) => {
        event.stopPropagation();
        const menu = $("salesCourseMenu");
        setSalesCourseMenuOpen(Boolean(menu?.hidden));
      });
      $("salesCourseSearch").addEventListener("input", filterSalesCourseOptions);
      $("salesCourseSearch").addEventListener("keydown", (event) => {
        event.stopPropagation();
        if (event.key === "Enter") $("applySalesFilterBtn").click();
      });
      $("salesCourseClearBtn").addEventListener("click", (event) => {
        event.stopPropagation();
        document.querySelectorAll("#salesCourseList input[type=checkbox]").forEach((input) => {
          input.checked = false;
        });
        syncSalesCoursePickerBtn([]);
      });
      $("salesCourseList").addEventListener("change", () => {
        syncSalesCoursePickerBtn(selectedCourseNames());
      });
      $("salesCoursePicker").addEventListener("click", (event) => {
        event.stopPropagation();
      });
      $("salesKeywordInput").addEventListener("keydown", (event) => {
        if (event.key === "Enter") $("applySalesFilterBtn").click();
      });
      $("salesShopKeywordInput").addEventListener("keydown", (event) => {
        if (event.key === "Enter") $("applySalesFilterBtn").click();
      });
      $("salesCobuilderKeywordInput").addEventListener("keydown", (event) => {
        if (event.key === "Enter") $("applySalesFilterBtn").click();
      });
      $("salesRoleInput").addEventListener("change", () => {
        $("applySalesFilterBtn").click();
      });
      document.querySelectorAll("[data-sales-view]").forEach((button) => {
        button.addEventListener("click", () => {
          const view = button.dataset.salesView || "shop";
          const alreadyOnPage = state.activePage === "sales-analysis";
          if (alreadyOnPage && state.salesView === view) return;
          state.salesView = view;
          state.salesPage = 1;
          state.activePage = "sales-analysis";
          state.navExpandedGroup = "sales-analysis";
          state.salesFilters.shopId = 0;
          state.salesFilters.personKey = "";
          state.salesFilters.unmatched = false;
          state.salesFilters.memberHandset = "";
          if (view === "orders") {
            state.salesFilters.shopKeyword = "";
            state.salesFilters.cobuilderKeyword = "";
            if ($("salesShopKeywordInput")) $("salesShopKeywordInput").value = "";
            if ($("salesCobuilderKeywordInput")) $("salesCobuilderKeywordInput").value = "";
          }
          renderShell();
          syncSalesViewUi();
          refresh();
        });
      });
      $("salesExportBtn").addEventListener("click", () => {
        if (state.salesView === "cobuilder") {
          downloadExcel("恒奕美源销售分析", "共建套餐销售", exportSalesCobuilderRows());
          return;
        }
        if (state.salesView === "course") {
          downloadExcel("恒奕美源销售分析", "套餐销售", exportSalesCourseRows());
          return;
        }
        if (state.salesView === "orders") {
          downloadExcel("恒奕美源销售分析", "订单明细", exportSalesOrderRows());
          return;
        }
        downloadExcel("恒奕美源销售分析", "店家套餐销售", exportSalesShopRows());
      });
      $("exportSalesDetailBtn").addEventListener("click", () => {
        downloadExcel("恒奕美源销售分析", "订单明细", exportSalesDetailRows());
      });
      $("closeSalesDetailBtn").addEventListener("click", closeSalesOverlay);
      $("salesDetailBackBtn").addEventListener("click", closeSalesOverlay);
      $("salesDetailOverlay").addEventListener("click", (event) => {
        if (event.target === $("salesDetailOverlay")) closeSalesOverlay();
      });
      document.addEventListener("click", (event) => {
        if (!$("salesCourseMenu")?.hidden) setSalesCourseMenuOpen(false);
        const orgToggle = event.target.closest("[data-org-toggle]");
        if (orgToggle) {
          const key = orgToggle.dataset.orgToggle;
          if (state.orgExpanded.has(key)) state.orgExpanded.delete(key);
          else state.orgExpanded.add(key);
          if (state.orgTree) renderOrgTree(state.orgTree);
          return;
        }
        const presetButton = event.target.closest("[data-date-target][data-date-preset]");
        if (presetButton) {
          applyDatePreset(presetButton.dataset.dateTarget, presetButton.dataset.datePreset);
          return;
        }
        const detailButton = event.target.closest("[data-detail-scope]");
        if (detailButton) {
          openOrderDetails(detailButton.dataset.detailScope, detailButton.dataset.detailKey);
          return;
        }
        const salesSortHeader = event.target.closest("[data-sales-sort]");
        if (salesSortHeader && salesViewSupportsSort()) {
          toggleSalesSort(salesSortHeader.dataset.salesSort || "");
          return;
        }
        const salesPeopleButton = event.target.closest("[data-sales-people]");
        if (salesPeopleButton) {
          const unmatched = salesPeopleButton.dataset.shopLevelName === "未归属";
          const shopPhone = salesPeopleButton.dataset.shopPhone || "";
          const shopName = salesPeopleButton.dataset.shopName || "";
          openSalesOrderView({
            courseName: salesPeopleButton.dataset.courseName || "",
            unmatched,
            shopId: unmatched ? 0 : Number(salesPeopleButton.dataset.shopId || 0),
            shopKeyword: shopPhone || shopName,
            memberHandset: unmatched ? shopPhone : ""
          });
          return;
        }
        const salesCourseOrdersButton = event.target.closest("[data-sales-course-orders]");
        if (salesCourseOrdersButton) {
          openSalesOrderView({
            courseName: salesCourseOrdersButton.dataset.courseName || ""
          });
          return;
        }
        const salesCobuilderOrdersButton = event.target.closest("[data-sales-cobuilder-orders]");
        if (salesCobuilderOrdersButton) {
          const personKey = salesCobuilderOrdersButton.dataset.personKey || "";
          const unmatched = personKey.startsWith("unmatched:");
          const cobuilderPhone = salesCobuilderOrdersButton.dataset.cobuilderPhone || "";
          const cobuilderName = salesCobuilderOrdersButton.dataset.cobuilderName || "";
          openSalesOrderView({
            courseName: salesCobuilderOrdersButton.dataset.courseName || "",
            unmatched,
            personKey,
            cobuilderKeyword: cobuilderPhone || cobuilderName,
            memberHandset: unmatched ? cobuilderPhone : ""
          });
          return;
        }
        const action = event.target?.dataset?.pageAction;
        if (!action) return;
        const [type, direction] = action.split(":");
        if (type === "pending") {
          state.pendingPage += direction === "next" ? 1 : -1;
          renderPendingDetail();
        }
        if (type === "success") {
          state.successPage += direction === "next" ? 1 : -1;
          renderSuccessList(state.groupbuy);
        }
        if (type === "ranking") {
          state.rankingPage += direction === "next" ? 1 : -1;
          renderLeaderRankings(state.groupbuy);
        }
        if (type === "binding") {
          state.bindingPage += direction === "next" ? 1 : -1;
          renderBindingTop(state.binding);
        }
        if (type === "reconciliation") {
          state.reconciliationPage += direction === "next" ? 1 : -1;
          refreshReconciliation();
        }
        if (type === "sales" && state.salesAnalysis) {
          state.salesPage += direction === "next" ? 1 : -1;
          renderSalesAnalysis(state.salesAnalysis);
        }
      });
      document.addEventListener("keydown", (event) => {
        const input = event.target?.closest?.("[data-page-input]");
        if (!input || event.key !== "Enter") return;
        event.preventDefault();
        input.blur();
      });
      document.addEventListener("change", (event) => {
        const input = event.target?.closest?.("[data-page-input]");
        if (!input) return;
        const nextPage = clampPagerPage(input.value, input.dataset.pageMax);
        if (!nextPage) {
          input.value = input.dataset.pageCurrent || "1";
          return;
        }
        goToPagerPage(input.dataset.pageInput, nextPage);
      });
      document.querySelectorAll("[data-binding-sort]").forEach((button) => {
        button.addEventListener("click", () => {
          state.bindingSort = button.dataset.bindingSort;
          state.bindingPage = 1;
          if (state.binding) renderBindingTop(state.binding);
        });
      });
      document.querySelectorAll(".page-tab").forEach((button) => {
        button.addEventListener("click", () => {
          const page = button.dataset.page;
          if (button.classList.contains("nav-parent")) state.navExpandedGroup = page;
          switchPage(page);
        });
      });
      $("orgTreeSearchInput")?.addEventListener("input", () => {
        state.orgQuery = $("orgTreeSearchInput").value;
        if (state.orgTree) renderOrgTree(state.orgTree);
      });
      $("orgTreeExpandAllBtn")?.addEventListener("click", () => {
        if (!state.orgTree?.root) return;
        const keys = new Set();
        collectExpandableOrgKeys(state.orgTree.root, keys);
        state.orgExpanded = keys;
        renderOrgTree(state.orgTree);
      });
      $("orgTreeCollapseAllBtn")?.addEventListener("click", () => {
        state.orgExpanded = new Set([state.orgTree?.root?.key || "root"]);
        renderOrgTree(state.orgTree);
      });
      document.querySelectorAll("[data-reconciliation-source]").forEach((button) => {
        button.addEventListener("click", () => {
          state.reconciliationSource = button.dataset.reconciliationSource;
          state.activePage = "reconciliation";
          state.reconciliationPage = 1;
          state.reconciliationQuery = "";
          state.reconciliationFilters.billNo = "";
          state.reconciliationFilters.cardNo = "";
          $("reconciliationBillNoInput").value = "";
          $("reconciliationCardNoInput").value = "";
          renderShell();
          renderReconciliationControls();
          renderReconciliationNavigation();
          refreshReconciliation();
        });
      });
      document.querySelectorAll("[data-groupbuy-tab]").forEach((button) => {
        button.addEventListener("click", () => {
          state.groupbuyTab = button.dataset.groupbuyTab;
          state.activePage = "groupbuy";
          renderShell();
          renderInnerTabs();
          if (!state.groupbuy) refresh();
        });
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        if (!$("salesCourseMenu")?.hidden) {
          setSalesCourseMenuOpen(false);
          return;
        }
        if ($("orderDetailOverlay").classList.contains("active")) closeOrderDetails();
      });
      document.querySelectorAll("[data-app-path]").forEach((link) => {
        link.href = appUrl(link.dataset.appPath);
      });

      Object.assign(state.groupbuyFilters, currentMonthRange());
      Object.assign(state.bindingFilters, todayRange());
      Object.assign(state.reconciliationFilters, currentMonthRange());
      Object.assign(state.salesFilters, rollingTwoMonthRange());
      $("beginDateInput").value = state.groupbuyFilters.beginDate;
      $("endDateInput").value = state.groupbuyFilters.endDate;
      $("bindingBeginDateInput").value = state.bindingFilters.beginDate;
      $("bindingEndDateInput").value = state.bindingFilters.endDate;
      $("salesBeginDateInput").value = state.salesFilters.beginDate;
      $("salesEndDateInput").value = state.salesFilters.endDate;
      $("salesKeywordInput").value = state.salesFilters.keyword;
      $("salesRoleInput").value = state.salesFilters.role;
      $("salesShopKeywordInput").value = state.salesFilters.shopKeyword;
      $("salesCobuilderKeywordInput").value = state.salesFilters.cobuilderKeyword;
      ["beginDateInput", "endDateInput"].forEach((id) => {
        $(id).addEventListener("change", () => updateDatePresetState("groupbuy"));
      });
      ["bindingBeginDateInput", "bindingEndDateInput"].forEach((id) => {
        $(id).addEventListener("change", () => updateDatePresetState("binding"));
      });
      ["salesBeginDateInput", "salesEndDateInput"].forEach((id) => {
        $(id).addEventListener("change", () => updateDatePresetState("sales-analysis"));
      });
      ["reconciliationBeginDateInput", "reconciliationEndDateInput"].forEach((id) => {
        $(id).addEventListener("change", () => updateDatePresetState("reconciliation"));
      });
      updateDatePresetState("groupbuy");
      updateDatePresetState("binding");
      updateDatePresetState("reconciliation");
      updateDatePresetState("sales-analysis");
      refresh();
