import { z } from "zod";
import type { Report } from "../packages/core/src/catalog.ts";

// Rank specificity, not sentiment. A complaint about timing is useful too.
export function excerpts(messages: string[], limit = 5) {
  const unique = new Map<string, string>();
  for (const raw of messages) {
    const text = raw
      .replace(/https?:\/\/\S+|@[\w.-]+/giu, "")
      .replace(/\s+/gu, " ")
      .trim()
      .slice(0, 180);
    const key = text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
    if (
      key.length < 6 ||
      /^(?:(?:ha|he|hi|hu|ja|lol|lmao|rofl|funny|nakakatawa|ang|grabe| )+)$/.test(
        key,
      )
    )
      continue;
    if (!unique.has(key)) unique.set(key, text);
  }
  const score = (text: string) =>
    Number(/\b\d{1,2}:\d{2}\b|["“”]/u.test(text)) * 3 +
    Number(
      /\b(?:when|nung|noong|pag|biglang|tapos|dahil|kasi|because|moment|part|ending|pause|timing|look|face|reaction|mukha|tingin|boses|linya|delivery|akala|plot twist|yung|iyong)\b/iu.test(
        text,
      ),
    ) *
      2 +
    Number(/😂|🤣|haha|tawa|laugh|funny|lmao/iu.test(text));
  return [...unique.values()]
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit);
}
export function audienceSample<
  T extends Pick<
    Report,
    "id" | "published" | "visible" | "exposed" | "laughs" | "comments"
  >,
>(reports: T[]) {
  const visible = reports
    .filter((r) => r.visible)
    .sort((a, b) => b.published - a.published);
  const popular = visible
    .filter((r) => r.exposed >= 5 && r.laughs > 0 && r.comments.length)
    .sort((a, b) => b.laughs - a.laughs || b.exposed - a.exposed)
    .slice(0, 4);
  const top = new Set(popular.map((r) => r.id));
  return [...new Set([...visible.slice(0, 12), ...popular])].map((report) => ({
    report,
    popular: top.has(report.id),
    feedback: excerpts(
      report.comments.map((c) => c.message),
      top.has(report.id) ? 6 : 2,
    ),
  }));
}

const search = z.object({
  items: z.array(
    z.object({
      id: z.object({ videoId: z.string().regex(/^[\w-]{11}$/) }),
      snippet: z.object({ title: z.string() }),
    }),
  ),
});
const threads = z.object({
  items: z.array(
    z.object({
      snippet: z.object({
        topLevelComment: z.object({
          snippet: z.object({ textDisplay: z.string() }),
        }),
      }),
    }),
  ),
});

export async function youtubeResearch(
  key: string | undefined,
  request = fetch,
) {
  const token = key?.trim();
  if (!token) return { status: "disabled", videos: [] };
  const signal = AbortSignal.timeout(8000);
  const get = async (
    path: string,
    params: Record<string, string>,
  ): Promise<unknown> => {
    const url = new URL("https://www.googleapis.com/youtube/v3/" + path);
    url.search = new URLSearchParams({ part: "snippet", ...params }).toString();
    const response = await request(url, {
      signal,
      redirect: "error",
      headers: { "X-Goog-Api-Key": token },
    });
    if (!response.ok) throw Error("Research unavailable");
    return response.json();
  };
  try {
    const results = search.parse(
      await get("search", {
        q: "Pinoy comedy skit",
        type: "video",
        regionCode: "PH",
        order: "viewCount",
        videoDuration: "short",
        publishedAfter: new Date(Date.now() - 30 * 86400000).toISOString(),
        maxResults: "4",
        fields: "items(id/videoId,snippet/title)",
      }),
    );
    const samples = await Promise.allSettled(
      results.items.slice(0, 4).map(async ({ id, snippet }, i) => {
        const rows = threads.parse(
          await get("commentThreads", {
            videoId: id.videoId,
            order: "relevance",
            textFormat: "plainText",
            maxResults: "30",
            fields: "items/snippet/topLevelComment/snippet/textDisplay",
          }),
        );
        return {
          url: "https://www.youtube.com/watch?v=" + id.videoId,
          title: snippet.title.slice(0, 120),
          searchRank: i + 1,
          sampled: rows.items.length,
          feedback: excerpts(
            rows.items.map(
              (r) => r.snippet.topLevelComment.snippet.textDisplay,
            ),
          ),
        };
      }),
    );
    const videos = samples.flatMap((s) =>
      s.status === "fulfilled" && s.value.feedback.length ? [s.value] : [],
    );
    return {
      status: videos.length ? "available" : "no usable comments",
      videos,
    };
  } catch {
    return { status: "unavailable", videos: [] };
  }
}
