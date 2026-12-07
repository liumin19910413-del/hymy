export function startSalesAnalysisScheduler(run: () => Promise<void>, intervalMs = 60_000) {
  let lastRunDate = "";
  const timer = setInterval(() => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date());
    const value = (type: string) => parts.find((part) => part.type === type)?.value || "";
    const date = `${value("year")}-${value("month")}-${value("day")}`;
    const hour = Number(value("hour"));
    const minute = Number(value("minute"));
    if (hour !== 0 || minute > 20 || lastRunDate === date) return;
    lastRunDate = date;
    void run().catch((error) => {
      console.error("sales analysis nightly sync failed", error);
    });
  }, intervalMs);
  if (typeof timer.unref === "function") timer.unref();
  return () => clearInterval(timer);
}
