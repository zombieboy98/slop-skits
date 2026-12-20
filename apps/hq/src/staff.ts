export const staff = [
  {
    name: "Pip",
    role: "Product owner",
    color: "#ffbe57",
    x: -5,
    detail:
      "Owns the entire product. Weighs founder suggestions and audience evidence, then decides what the team builds.",
  },
  {
    name: "Reel",
    role: "Video producer",
    color: "#ef8cba",
    x: 0,
    detail:
      "Turns approved briefs into skits using the audio library and reusable assets.",
  },
  {
    name: "Byte",
    role: "Developer",
    color: "#68dfcc",
    x: 5,
    detail: "Implements engineering tasks and runs automated quality checks.",
  },
];
export type Employee = (typeof staff)[number];
