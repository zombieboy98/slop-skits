import { execFileSync } from "node:child_process";

type Command = (
  program: string,
  args: string[],
  env?: Record<string, string>,
) => string;

export function migrationTarget(value: string | undefined) {
  const invalid = new Error(
    "Set DATABASE_URL to a Supabase shared pooler URL with a URL-encoded database password.",
  );
  if (!value) throw invalid;
  try {
    const url = new URL(value);
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      !/^aws-[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) ||
      !/^postgres\.[a-z0-9]{20}$/.test(url.username) ||
      !["6543", "5432"].includes(url.port) ||
      url.pathname !== "/postgres" ||
      !url.password ||
      url.hash
    )
      throw invalid;
    const password = decodeURIComponent(url.password);
    if (
      ["[YOUR-PASSWORD]", "<encoded-password>"].includes(password) ||
      password.includes("\0")
    )
      throw invalid;
    url.password = "";
    url.port = "5432";
    url.search = "?sslmode=require";
    return { remote: url.href, env: { PGPASSWORD: password } };
  } catch {
    throw invalid;
  }
}

export function release(
  run: Command,
  databaseUrl: string | undefined,
  base?: string,
) {
  const git = (...args: string[]) => run("git", args);
  const sha = git("rev-parse", "HEAD");
  function verify() {
    if (
      git("branch", "--show-current") !== "main" ||
      git("rev-parse", "HEAD") !== sha ||
      git("status", "--porcelain", "--untracked-files=all")
    )
      throw Error("Release requires a clean, unchanged main checkout.");
  }
  verify();
  if (base && git("rev-parse", "HEAD^") !== base)
    throw Error("Unexpected Byte parent");
  run("corepack", ["pnpm", "check:project"]);
  run("node", ["tests/office.mjs"]);
  run("node", ["tests/feed.mjs"]);
  run("corepack", ["pnpm", "run", "build:vercel"]);
  run("node", ["tests/vercel.mjs"]);
  if (
    base &&
    git("ls-remote", "--exit-code", "origin", "refs/heads/main").split(
      /\s/,
    )[0] !== base
  )
    throw Error("Remote main changed");
  verify();
  const ref = sha + ":refs/heads/main";
  const env = {
    SLOPSKITS_RELEASE_SHA: sha,
    GIT_CONFIG_COUNT: "2",
    GIT_CONFIG_KEY_0: "http.postBuffer",
    GIT_CONFIG_VALUE_0: "16777216",
    GIT_CONFIG_KEY_1: "http.version",
    GIT_CONFIG_VALUE_1: "HTTP/1.1",
  };
  run("git", ["push", "--dry-run", "origin", ref], env);
  const migrations = git(
    "ls-tree",
    "-r",
    "--name-only",
    sha,
    "--",
    "supabase/migrations",
  );
  if (
    migrations
      .split("\n")
      .some((path) => path && path !== "supabase/migrations/.gitkeep")
  ) {
    const target = migrationTarget(databaseUrl);
    const migrate = [
      "pnpm",
      "exec",
      "supabase",
      "db",
      "push",
      "--remote=" + target.remote,
      "--skip-vault",
    ];
    run("corepack", [...migrate, "--dry-run"], target.env);
    verify();
    run("corepack", [...migrate, "--yes"], target.env);
    verify();
  } else {
    console.log("No migration files in the checked commit.");
  }
  verify();
  run("git", ["push", "origin", ref], env);
  if (
    git("ls-remote", "--exit-code", "origin", "refs/heads/main").split(
      /\s/,
    )[0] !== sha
  )
    throw Error("Remote main verification failed");
  return sha;
}

if (import.meta.main) {
  const databaseUrl = process.env.DATABASE_URL;
  for (const key of Object.keys(process.env)) {
    if (
      key === "DATABASE_URL" ||
      key === "FOUNDER_PASSWORD" ||
      key.startsWith("R2_")
    )
      delete process.env[key];
  }
  const sha = release(
    (program, args, env) => {
      const capture = program === "git" && args[0] !== "push";
      const result = execFileSync(program, args, {
        encoding: "utf8",
        stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
        env: { ...process.env, ...env },
      });
      return result?.trim() ?? "";
    },
    databaseUrl,
    process.env.BYTE_BASE,
  );
  console.log("Verified origin/main", sha);
}
