export function day() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}

// Manila is UTC+08:00 year-round. Store the absolute instant across restarts.
export function nextNight(now = Date.now()) {
  const local = new Date(now + 8 * 3600000);
  const tonight = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate(),
    11,
  );
  return tonight > now ? tonight : tonight + 86400000;
}
