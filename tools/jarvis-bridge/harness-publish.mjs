// ---------------------------------------------------------------------------
// Put it live: everything git, done by this helper and never by the builder.
//
// The builder's sandbox cannot write .git, and that is right: .git is shared
// with the owner's real checkout, so a model that can write a hook or a config
// there can run code outside its own copy. "Put it live" used to ask that same
// builder to commit, push and merge, so it stopped on `index.lock: Permission
// denied` every time (measured 28 Dec 2026). The owner's press is the yes; this
// file does the work.
//
// It takes the thread's folder to a merged pull request and then waits until
// the site is really serving it. Every step can be run again: a press after a
// failure carries on from what is already done.
// ---------------------------------------------------------------------------

import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Files a script writes from the code. After a merge they are made again. */
const GENERATED = new Set(["src/lib/timeline/feature-log.json", "src/lib/timeline/app-records.json", "docs/apps/README.md"]);

/** What makes them, in order. A repository without the script skips it. */
const MAKERS = ["scripts/timeline-log.mjs", "scripts/apps-index.mjs", "scripts/app-records.mjs"];

const DEPLOY_CHECK = /^(Workers Builds|Cloudflare Pages|Vercel)\b/i;

/** Never published, whoever asks. */
const SECRET = /(^|\/)(\.env(?!\.example$)[^/]*|[^/]*\.pem|id_rsa[^/]*|node_modules(\/.*)?)$/i;

/** Changes how the site or this PC runs, not how a page looks. Asked about by name first. */
const REACHING = /^(\.github\/|\.claude\/|claude-home\/|tools\/jarvis-bridge\/|package(-lock)?\.json$|\.npmrc$|wrangler\.|open-next\.config|next\.config|vercel\.)/i;

export const secretFiles = (files) => files.filter((f) => SECRET.test(f));
export const reachingFiles = (files) => files.filter((f) => REACHING.test(f));

const defaultRun = (command, args, cwd, timeout = 180_000) =>
  new Promise((done) => {
    execFile(
      command,
      args,
      { cwd, timeout, windowsHide: true, maxBuffer: 24 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } },
      (e, stdout, stderr) => done({ ok: !e, out: String(stdout ?? ""), err: String(stderr || e?.message || "") }),
    );
  });

/** Next adds its own build folder to tsconfig's include when a preview runs. Is that all that changed? */
export function onlyPreviewTouched(before, after) {
  const plain = (t) => t.replace(/"\.next[^"]*"\s*,?/g, "").replace(/\s+/g, "").replace(/,(?=[\]}])/g, "");
  return plain(before) === plain(after);
}

const lines = (text) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const tail = (r) => lines(`${r.out}\n${r.err}`).slice(-3).join(" ").slice(0, 400);

/** A stop with a sentence the owner can read. `held` means their yes would let it through. */
class Halt extends Error {
  constructor(why, held = false) {
    super(why);
    this.held = held;
  }
}

/**
 * Publish one thread's folder. `step(text)` hears each stage in plain words.
 *
 * Returns { state: "live" | "merged" | "held" | "failed", why, pr }. It does
 * not throw: a page is waiting for a sentence, not a stack.
 */
export async function publishWork({
  path, repo, branch, base, title, body = "", sure = false,
  step = () => {}, run = defaultRun, wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  now = Date.now, deployMs = 20 * 60_000,
}) {
  const git = (args, timeout) => run("git", args, path, timeout);
  const gh = (args, timeout) => run("gh", args, path, timeout);
  const must = async (r, why) => {
    const got = await r;
    if (!got.ok) throw new Halt(`${why} ${tail(got)}`.trim());
    return got.out;
  };
  let pr = "";

  try {
    if (!path || !existsSync(path)) throw new Halt("That build's folder is gone.");
    if (!/^[\w][\w./-]*$/.test(String(branch || ""))) throw new Halt("That build has no branch to publish.");

    step("Getting the newest version of your site");
    const head = await git(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
    const main = head.ok ? head.out.trim().replace(/^origin\//, "") : "main";
    await must(git(["fetch", "origin", main]), "GitHub did not answer.");

    // The folder was cut from the owner's checkout. Anything that checkout held
    // and GitHub does not would ride along, and nobody looked at that.
    // Everything worth a second yes is gathered first, so it is asked once.
    const asks = [];
    const cut = await git(["merge-base", "HEAD", base]);
    if (cut.ok) {
      const others = lines(await must(git(["log", "--no-merges", "--format=%s", `origin/${main}..${cut.out.trim()}`]), "Could not read the history."));
      if (others.length) {
        asks.push(
          `This copy also holds ${others.length} other change${others.length === 1 ? "" : "s"} that never went live: ${others.slice(0, 3).join("; ")}. Putting this live would put ${others.length === 1 ? "that" : "those"} live too.`,
        );
      }
    }

    const tsconfig = join(path, "tsconfig.json");
    const was = await git(["show", "HEAD:tsconfig.json"]);
    if (was.ok && existsSync(tsconfig) && onlyPreviewTouched(was.out, readFileSync(tsconfig, "utf8"))) {
      await git(["checkout", "HEAD", "--", "tsconfig.json"]);
    }

    await must(git(["add", "-A"]), "Could not collect the change.");
    const mine = lines(await must(git(["diff", "--cached", "--name-only", "HEAD"]), "Could not read the change."));
    const already = lines(await must(git(["diff", "--name-only", `origin/${main}...HEAD`]), "Could not read the change."));
    const files = [...new Set([...already, ...mine])];
    if (!files.length) throw new Halt("There is nothing to put live: this build changed no files, or they are already part of your site.");
    const secret = secretFiles(files);
    if (secret.length) throw new Halt(`Not published: it includes ${secret.slice(0, 3).join(", ")}, which can hold keys and must stay on this PC.`);
    const reaching = reachingFiles(files);
    if (reaching.length) {
      asks.push(`This also changes how your site or this PC runs, not just the page: ${reaching.slice(0, 5).join(", ")}${reaching.length > 5 ? " and more" : ""}.`);
    }
    if (asks.length && !sure) throw new Halt(asks.join(" "), true);

    if (mine.length) {
      step(`Saving ${mine.length} file${mine.length === 1 ? "" : "s"}`);
      await must(git(["commit", "-m", title, ...(body ? ["-m", body] : [])]), "Could not save the change.");
    }

    let merged = "";
    // Another session can land on main between the merge and the press of the
    // button, so the whole stretch is tried again rather than reported.
    for (let round = 1; !merged; round++) {
      await must(git(["fetch", "origin", main]), "GitHub did not answer.");
      const behind = Number((await must(git(["rev-list", "--count", `HEAD..origin/${main}`]), "Could not compare with your site.")).trim()) > 0;
      if (behind) {
        step("Combining it with what changed on your site since");
        const m = await git(["merge", "--no-edit", `origin/${main}`]);
        if (!m.ok) {
          const clash = lines((await git(["diff", "--name-only", "--diff-filter=U"])).out);
          const real = clash.filter((f) => !GENERATED.has(f));
          if (!clash.length || real.length) {
            await git(["merge", "--abort"]);
            throw new Halt(
              real.length
                ? `The same part of your site was changed since this was built (${real.slice(0, 4).join(", ")}). Ask for the change again and it will be made on the newest version.`
                : `Could not combine it with your site. ${tail(m)}`,
            );
          }
          await must(git(["checkout", "--theirs", "--", ...clash]), "Could not combine it with your site.");
          await must(git(["add", "--", ...clash]), "Could not combine it with your site.");
          await must(git(["commit", "--no-edit"]), "Could not combine it with your site.");
        }
      }

      for (const maker of MAKERS) {
        if (!existsSync(join(path, maker))) continue;
        await must(run(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", maker], path), `${maker} failed.`);
      }
      const records = lines(await must(git(["status", "--porcelain"]), "Could not read the change."));
      if (records.length) {
        await must(git(["add", "-A"]), "Could not save the records.");
        await must(git(["commit", "-m", "Projects Timeline: log the change"]), "Could not save the records.");
      }

      // The checks passed on the change alone. Combined with newer code, the
      // types are what can break; a failed site build would keep the old one up.
      const tsc = join(path, "node_modules", "typescript", "bin", "tsc");
      if (behind && existsSync(tsconfig) && existsSync(tsc)) {
        step("Checking the two together");
        await must(run(process.execPath, [tsc, "-p", "tsconfig.json", "--noEmit"], path, 10 * 60_000), "It no longer fits the newest version of your site.");
      }

      step("Sending it to GitHub");
      await must(git(["push", "origin", `HEAD:refs/heads/${branch}`]), "GitHub refused the change.");
      const open = await gh(["pr", "list", "--head", branch, "--base", main, "--state", "open", "--json", "url", "--jq", ".[0].url // \"\""]);
      pr = open.ok ? open.out.trim() : "";
      if (!pr) {
        pr = lines(await must(gh(["pr", "create", "--base", main, "--head", branch, "--title", title, "--body", body || title]), "GitHub would not open the pull request.")).at(-1) ?? "";
      }

      const sha = (await must(git(["rev-parse", "HEAD"]), "Could not read the change.")).trim();
      let last = null;
      // GitHub needs a few seconds to work out that a new pull request can merge.
      for (let i = 0; i < 5; i++) {
        last = await gh(["pr", "merge", pr, "--merge", "--match-head-commit", sha]);
        const seen = await gh(["pr", "view", pr, "--json", "state,mergeCommit", "--jq", ".state + \" \" + (.mergeCommit.oid // \"\")"]);
        const [state, oid] = seen.out.trim().split(" ");
        if (state === "MERGED" && oid) {
          merged = oid;
          break;
        }
        await wait(4_000);
      }
      if (!merged && round >= 3) throw new Halt(`GitHub would not merge it. ${last ? tail(last) : ""}`.trim());
    }

    // The next build is cut from the owner's checkout, so it should have this
    // too. Forward only: git refuses by itself if anything there is in the way.
    if (repo && existsSync(repo)) {
      const on = await run("git", ["rev-parse", "--abbrev-ref", "HEAD"], repo);
      const dirty = await run("git", ["status", "--porcelain", "--untracked-files=no"], repo);
      if (on.ok && on.out.trim() === main && dirty.ok && !dirty.out.trim()) {
        await run("git", ["fetch", "origin", main], repo);
        await run("git", ["merge", "--ff-only", `origin/${main}`], repo);
      }
    }

    step("Your site is updating. This takes about five minutes");
    const started = now();
    let sha = merged;
    while (now() - started < deployMs) {
      const r = await gh(["api", `repos/{owner}/{repo}/commits/${sha}/check-runs`, "--jq", ".check_runs[] | [.name, .status, (.conclusion // \"\")] | @tsv"]);
      const found = r.out.split(/\r?\n/).map((l) => l.split("\t")).find((c) => DEPLOY_CHECK.test(c[0] ?? ""));
      if (found?.[1] === "completed") {
        if (found[2] === "success") return { state: "live", why: "", pr };
        if (found[2] === "cancelled" || found[2] === "skipped" || found[2] === "stale") {
          // A newer change took its place, and that one carries this one.
          const next = (await gh(["api", `repos/{owner}/{repo}/commits/${main}`, "--jq", ".sha"])).out.trim();
          if (next && next !== sha) {
            sha = next;
            continue;
          }
        }
        return { state: "failed", why: "It is merged, but the site could not be built with it, so visitors still see the version from before.", pr };
      }
      if (r.ok && !found && now() - started > 4 * 60_000) {
        return { state: "merged", why: "It is merged on GitHub. Nothing there says when this site updates, so look at the page to be sure.", pr };
      }
      await wait(15_000);
    }
    return { state: "merged", why: "It is merged, but the site had not finished updating after 20 minutes. Look at the page to be sure.", pr };
  } catch (e) {
    return { state: e instanceof Halt && e.held ? "held" : "failed", why: String(e?.message ?? e), pr };
  }
}
