// Only refresh visible pages. A tab switch or slow response must not replay old data.
export function pollVisible(
  url: string,
  interval: number,
  receive: (body: unknown, response: Response) => void,
  failed: (status?: number) => void,
) {
  let timer: number | undefined;
  let active: AbortController | undefined;
  function stop() {
    window.clearTimeout(timer);
    active?.abort();
    active = undefined;
  }
  async function refresh() {
    stop();
    if (document.hidden) return;
    const request = new AbortController();
    active = request;
    const timeout = window.setTimeout(() => request.abort(), 12000);
    try {
      const response = await fetch(url, { signal: request.signal });
      if (!response.ok) {
        if (active === request) failed(response.status);
        return;
      }
      const body: unknown = await response.json();
      if (active === request) receive(body, response);
    } catch {
      if (active === request) failed();
    } finally {
      window.clearTimeout(timeout);
      if (active === request) {
        active = undefined;
        timer = window.setTimeout(start, interval);
      }
    }
  }
  function start() {
    void refresh();
  }
  document.addEventListener("visibilitychange", start);
  start();
  return () => {
    document.removeEventListener("visibilitychange", start);
    stop();
  };
}
