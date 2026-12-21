import type { Store } from "./database.ts";
import type { Skit } from "./skit.ts";
import { z } from "zod";
import { skit } from "./skit.ts";

export const locations = {
  jeepney:
    "Moving jeepney. Passenger pays driver. An absurd avalanche of the selected item comes back as change.",
  court:
    "Barangay basketball court. Shooter shoots, defender watches. The hoop returns the selected item instead of the ball.",
  news: "Live TV. A tabby anchor and a black cat correspondent in an inset. The breaking story takes over the screen: the selected item on a rotating news graphic. Both cats stare in shock.",
  karaoke:
    "Videoke stage. Singer and judge. The score collapses to zero, the selected item rains onto the stage.",
  office:
    "Night shift. Worker and supervisor. A printer jams, then spits out a tower of the selected item.",
  call: "Split-screen video call. A is in a sunny room above, B in a bedroom at night below. The selected item falls through the divider from A to B and bounces on B's head.",
  beach:
    "Beach at sunset. Tourist and vendor. A crab steals the selected item and scuttles away.",
  store:
    "Sari-sari store. Customer and shopkeeper. Selected item grows absurdly large between them.",
  location:
    "Build a named location using set.name (short sign), place (counter, home or street) and time (day, sunset or night). Two actors. Optional prop pops into view on the last line.",
} satisfies Partial<Record<Skit["scene"], string>>;
type Location = keyof typeof locations;
export function rotation(recent: string[], count: number) {
  const options = Object.keys(locations).filter((s): s is Location =>
    Object.hasOwn(locations, s),
  );
  const age = (scene: Location) =>
    recent.includes(scene) ? recent.indexOf(scene) : Infinity;
  options.sort((a, b) => age(b) - age(a));
  return Array.from(
    { length: count },
    (_, i) => options[i % options.length] ?? "store",
  );
}
export async function lineup(db: Store, count: number) {
  const recent = await db
    .prepare(
      "SELECT scene FROM slopskits.production_scripts JOIN slopskits.clips ON id=clip WHERE published>0 ORDER BY published DESC LIMIT 30",
    )
    .all();
  return rotation(
    recent.map((r) => String(r.scene)),
    count,
  );
}
type Recording = { id: number; seconds: number };
export function sequences(audio: Recording[]) {
  const viable = audio
    .filter((r) => r.seconds > 0 && r.seconds <= 30)
    .slice(0, 30);
  const options = new Map<string, number>();
  function add(picks: Recording[]) {
    const duration = picks.reduce((n, r) => n + r.seconds, 0);
    const required = duration + picks.length - 1;
    const seconds = Math.min(30, Math.max(10, Math.ceil(required + 0.6)));
    if (duration >= 6 && required <= 30)
      options.set(picks.map((r) => r.id).join("-"), seconds);
  }
  for (const a of viable) {
    add([a]);
    for (const b of viable) if (a.id !== b.id) add([a, b]);
  }
  if (options.size < 32) {
    for (const a of viable)
      for (const b of viable)
        for (const c of viable)
          if (a.id !== b.id && b.id !== c.id && a.id !== c.id) add([a, b, c]);
  }
  // Sample across the catalog rather than filling the schema with every permutation.
  const entries = [...options];
  return new Map(
    Array.from(
      { length: Math.min(96, entries.length) },
      (_, i) =>
        entries[
          Math.floor((i * entries.length) / Math.min(96, entries.length))
        ],
    ).filter((e) => e !== undefined),
  );
}
export function writingPlan(audio: Recording[], scenes: Location[]) {
  const choices = sequences(audio);
  if (!choices.size)
    throw Error("Need six seconds of distinct playable recordings");
  const slot = skit
    .omit({
      performance: true,
      seconds: true,
      audioId: true,
      extra: true,
      scene: true,
    })
    .extend({
      sequence: z.enum([...choices.keys()]),
      reveal: z.enum(["rice", "phone", "fishball", "receipt"]),
    });
  const keys = scenes.map((scene, i) => scene + "_" + (i + 1));
  const schema = z.object(Object.fromEntries(keys.map((k) => [k, slot])));
  return {
    schema,
    compile(rows: z.infer<typeof schema>) {
      return keys.map((key, i) => {
        const row = rows[key];
        if (!row) throw Error("Missing shot");
        const [audioId, ...extra] = row.sequence.split("-").map(Number);
        return skit.parse({
          ...row,
          scene: scenes[i],
          audioId,
          extra,
          seconds: choices.get(row.sequence),
        });
      });
    },
  };
}
