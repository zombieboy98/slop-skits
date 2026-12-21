const panels = [
  ["Ma, anong baon ko?", "A schoolboy calls out in the kitchen."],
  ["Nasa freezer, anak!", "His mother points to the freezer."],
  ["Wow, ice cream!", "He hugs a purple ice cream tub."],
  ["Tilapia flavor?!", "He lifts the lid and finds a whole fish staring back."],
] as const;

export function Comic() {
  return (
    <div className="comic-grid">
      {panels.map(([line, description]) => (
        <div className="comic-panel" key={line}>
          <div role="img" aria-label={description} />
          <b lang="fil">{line}</b>
        </div>
      ))}
    </div>
  );
}
