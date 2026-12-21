import ts from "typescript-eslint";
export default [
  { ignores: [".data/**", "**/dist/**", "**/node_modules/**"] },
  ...ts.configs.recommendedTypeChecked.map((rule) => ({
    ...rule,
    files: ["**/*.{ts,tsx}"],
  })),
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { parserOptions: { projectService: true } },
    linterOptions: { noInlineConfig: true },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        { assertionStyle: "never" },
      ],
    },
  },
  ...[
    ["apps/**", ["node:*", "**/server/**"]],
    [
      "packages/core/**",
      ["node:*", "**/apps/**", "**/server/**", "three", "react", "three/*"],
    ],
    ["server/**", ["**/apps/**", "react", "three"]],
  ].map(([files, patterns]) => ({
    files: [files + "/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns }] },
  })),
];
