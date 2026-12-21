import type { Clip } from "../../../packages/core/src/catalog.ts";
import baon from "../../../packages/core/src/baon.webp";
export function Comic({ clip }: { clip: Clip }) {
  return (
    <div className="comic-grid">
      {clip.panels.map(({ line, description }, i) => (
        <div className="comic-panel" key={i}>
          <div className="artwork">
            <img
              loading="lazy"
              src={clip.art ?? baon}
              alt={description}
              style={{ left: i % 2 ? "-100%" : 0, top: i > 1 ? "-100%" : 0 }}
            />
          </div>
          <b lang="fil">{line}</b>
        </div>
      ))}
    </div>
  );
}
