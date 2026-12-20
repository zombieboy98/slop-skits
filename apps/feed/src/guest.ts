// A browser-local preference namespace. Never use this ID to authorize requests.
export function openGuest(getStorage: () => Storage, makeId: () => string) {
  let storage: Storage | undefined;
  const key = "slopskits:guest:v1";
  let id: string;
  try {
    storage = getStorage();
    const saved = storage.getItem(key);
    if (
      saved &&
      /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(
        saved,
      )
    )
      id = saved;
    else {
      id = makeId();
      storage.setItem(key, id);
    }
  } catch {
    storage = undefined;
    id = makeId();
  }
  const memory = new Map<string, string>();
  function voteKey(clip: string) {
    return "vote:" + id + ":" + clip;
  }
  return {
    id,
    read(clip: string) {
      if (memory.has(clip)) return memory.get(clip);
      try {
        return storage?.getItem(voteKey(clip));
      } catch {
        return undefined;
      }
    },
    vote(clip: string, value: string) {
      memory.set(clip, value);
      try {
        if (value) storage?.setItem(voteKey(clip), value);
        else storage?.removeItem(voteKey(clip));
      } catch {
        storage = undefined;
      }
    },
  };
}
