"use client";

// ---------------------------------------------------------------------------
// Setting up the "Notes to Jarvis" Shortcut — the exact taps, with the
// person's own link ready to copy, and a "Test my link" check.
//
// Apple Notes has no API and Shortcuts can't be installed from a website
// without an iCloud link, so these are the fewest steps that really work:
// one Shortcut (Find Notes → send each one) and one daily automation.
//
// The link is pasted into a separate URL action placed BEFORE Get Contents of
// URL, both inside the Repeat (owner, 2026-12-03, from actually building it on
// his phone). Telling someone to add Get Contents of URL and "tap the blue URL
// and paste your link" doesn't work: inside a Repeat that field is a variable
// slot, so there is nowhere to paste. Keep the URL action first.
//
// Find Notes is set with Sort by + Order + Limit, NOT with a date filter.
// Two reasons, both learned the hard way (owner, 2026-12-03): on the phone
// "Last Modified Date" lives behind the Sort by button, so an instruction to
// find it under Add Filter sends people looking for something that isn't
// there; and because re-sending a note never makes a duplicate here (keyOf +
// fingerprint), "the newest 10" is simpler than any date window and needs no
// filter at all. Don't reintroduce the filter.
//
// The last two actions (step 8) are the roster: one more URL + Get Contents of
// URL AFTER End Repeat, posting a field called `names` holding the Notes
// variable. That is the only way Jarvis can learn a note was deleted on the
// phone — there is no Notes API and no delete webhook, so the phone simply
// stops listing it. engine.reconcile() holds the guards that stop a failed
// action wiping everything. They are optional on purpose: a Shortcut without
// them works exactly as before.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { Icon } from "../icons";

export const SHORTCUT_NAME = "Notes to Jarvis";

export function IphoneNotesSetup({
  push,
  pushError,
  lastFail,
  busy,
  onRotate,
  onCopied,
}: {
  push: string;
  pushError: string;
  /** The last push that held no note — what arrived and the fix. */
  lastFail?: { at: string; shape: string; reason: string } | null;
  busy: boolean;
  onRotate: () => void;
  onCopied: () => void;
}) {
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  // The address of this site, read off the link itself so it is always the one
  // the phone must actually open — never a guess and never a hardcoded domain.
  let site = "";
  try {
    if (push) site = new URL(push).origin;
  } catch {
    site = "";
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(push);
      onCopied();
    } catch {
      window.prompt("Copy your link:", push);
    }
  };

  const check = async () => {
    setTesting(true);
    try {
      const res = await fetch(push, { cache: "no-store" });
      const j = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      setTest({ ok: res.ok, text: j.message || j.error || (res.ok ? "Link works." : "That link didn't work.") });
    } catch {
      setTest({ ok: false, text: "No connection — try again." });
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="ipn-panel ipn-setup" aria-label="iPhone setup">
      <p className="ipn-kicker">Set up your iPhone · about 5 minutes · no app to install</p>

      <div className="ipn-linkbox">
        <p className="ipn-soft">Your private link (only your Shortcut uses it):</p>
        {pushError ? (
          <p className="ipn-bad">{pushError}</p>
        ) : (
          <>
            <code className="ipn-mono ipn-url">{push || "Making your link…"}</code>
            <div className="ipn-item-actions">
              <button type="button" className="ipn-btn ipn-btn--go" onClick={() => void copy()} disabled={!push}>
                <Icon.Copy width={13} height={13} aria-hidden /> Copy link
              </button>
              <button type="button" className="ipn-btn" onClick={() => void check()} disabled={!push || testing}>
                {testing ? "Checking…" : "Test my link"}
              </button>
              <button type="button" className="ipn-btn" onClick={onRotate} disabled={busy}>
                {busy ? "Making…" : "New link"}
              </button>
            </div>
            {test && <p className={test.ok ? "ipn-good" : "ipn-bad"}>{test.text}</p>}
          </>
        )}
      </div>

      {lastFail && (
        <div className="ipn-linkbox" role="status">
          <p className="ipn-bad">Last try from your iPhone didn&apos;t bring a note ({new Date(lastFail.at).toLocaleString()}).</p>
          <p className="ipn-soft ipn-mono" style={{ marginTop: 6 }}>{lastFail.shape}</p>
          <p className="ipn-soft" style={{ marginTop: 6 }}>
            <b>Fix:</b> {lastFail.reason}
          </p>
        </div>
      )}

      <ol className="ipn-steps">
        <li>
          <b>Open this page on your iPhone.</b> In Safari go to{" "}
          <code className="ipn-mono">{site ? `${site}/apps/iphone-notes` : "your Jarvis site"}</code>, tap <b>iPhone setup</b>, then
          tap <b>Copy link</b> above.
          <span className="ipn-faint">
            That link has your own private key in it, so copy it — don&apos;t retype it. Setting this up on a computer works too; you
            just have to get the link onto the phone (text it to yourself, or use Notes).
          </span>
        </li>
        <li>
          Open the <b>Shortcuts</b> app → tap <b>+</b> (top right) → tap the name at the top and call it <b>{SHORTCUT_NAME}</b>.
        </li>
        <li>
          Tap <b>Search Actions</b>, type <b>Find Notes</b>, tap it. Then set these three on the action — <b>ignore Add Filter</b>:
          <table className="ipn-table">
            <thead>
              <tr>
                <th>Tap this</th>
                <th>Pick</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <b>Sort by</b>
                </td>
                <td>Last Modified Date</td>
              </tr>
              <tr>
                <td>
                  <b>Order</b>
                </td>
                <td>Latest First</td>
              </tr>
              <tr>
                <td>
                  <b>Limit</b>
                </td>
                <td>on, and <b>10</b> Notes</td>
              </tr>
            </tbody>
          </table>
          <span className="ipn-faint">
            Tap <b>Sort by</b> first — <i>Order</i> only appears after you&apos;ve picked what to sort by. That&apos;s your 10 newest
            notes, every run. Sending the same note again never makes a duplicate here, so there is nothing to filter by date.
            <b> First run only:</b> set Limit to <b>50</b> to pull in your recent notes, then put it back to 10.
          </span>
        </li>
        <li>
          Search <b>Repeat with Each</b> and add it under Find Notes (it fills in <i>Notes</i> by itself).
        </li>
        <li>
          <b>The link goes in its own action first.</b> Search <b>URL</b> (just those three letters — it&apos;s its own action) and
          put it <b>inside</b> the Repeat, between <i>Repeat with Each</i> and <i>End Repeat</i>. Tap its box and <b>paste your
          link</b>.
          <span className="ipn-faint">
            This is the step that&apos;s easy to get wrong: paste the link here, into the <b>URL</b> action, before the next action
            exists. There is nowhere to paste it afterwards.
          </span>
        </li>
        <li>
          Now search <b>Get Contents of URL</b> and put it <b>directly under</b> that URL action, still inside the Repeat. It picks
          up your link from the step above by itself — you don&apos;t paste it again.
        </li>
        <li>
          On that same action tap <b>▸ Show More</b>. Set <b>Method</b> to <b>POST</b> and <b>Request Body</b> to <b>JSON</b>. Then
          tap <b>Add new field → Text</b> <b>once</b> and fill in the two boxes it gives you:
          <table className="ipn-table">
            <thead>
              <tr>
                <th>Box</th>
                <th>What goes in it</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <b>Key</b>
                </td>
                <td>
                  Type <span className="ipn-mono">body</span>
                </td>
              </tr>
              <tr>
                <td>
                  <b>Value</b>
                </td>
                <td>
                  <b>Tap the Value box</b>, then pick <b>Repeat Item</b> from the bar above the keyboard. Don&apos;t type anything
                  here — it has to be the blue <b>Repeat Item</b> bubble, not <i>Contents of URL</i> and not <i>Notes</i>.
                </td>
              </tr>
            </tbody>
          </table>
          <span className="ipn-faint">
            That one field is all Jarvis needs — it reads the title from the note itself. (Optional extras, each a <b>Repeat Item</b> bubble you tap to pick a property: <span className="ipn-mono">created</span> = Creation Date, <span className="ipn-mono">folder</span> = Folder.)
          </span>
        </li>
        <li>
          <b>Optional — let Jarvis notice when you delete a note.</b> Scroll to the very bottom, <b>under</b> <i>End Repeat</i>, and add two
          more actions there:
          <table className="ipn-table">
            <thead>
              <tr>
                <th>Add this</th>
                <th>Set it to</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <b>URL</b>
                </td>
                <td>Paste the same link again</td>
              </tr>
              <tr>
                <td>
                  <b>Get Contents of URL</b>
                </td>
                <td>
                  <b>▸ Show More</b> → Method <b>POST</b>, Request Body <b>JSON</b>, then <b>Add new field → Text</b>: Key{" "}
                  <span className="ipn-mono">names</span>, and for the Value tap the box and pick <b>Notes</b> (the one from Find
                  Notes — <i>not</i> Repeat Item)
                </td>
              </tr>
            </tbody>
          </table>
          <span className="ipn-faint">
            This sends the list of notes you still have, so anything you deleted on your phone stops showing here too. Skip it and
            everything else still works — notes just never disappear on their own. Your notes are never changed: Jarvis only stops
            showing one. Anything it already added to a list or your calendar stays there.
          </span>
        </li>
        <li>
          Tap <b>Done</b>, then tap the Shortcut once to run it. Allow it to use <b>Notes</b> and to connect to the site when it asks (<b>Always Allow</b>). Your notes show up here within a minute.
        </li>
        <li>
          <b>Make it run by itself.</b> In Shortcuts tap <b>Automation</b> at the bottom, then <b>+</b> at the top right, then{" "}
          <b>Time of Day</b>.
          <table className="ipn-table">
            <thead>
              <tr>
                <th>Screen</th>
                <th>Do this</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Time of Day</td>
                <td>
                  Pick a time (9:00 PM is fine) · <b>Daily</b> · <b>Run Immediately</b> · <b>Notify When Run</b> off → <b>Next</b>
                </td>
              </tr>
              <tr>
                <td>Pick the shortcut</td>
                <td>
                  Search <b>{SHORTCUT_NAME}</b> and tap it
                </td>
              </tr>
            </tbody>
          </table>
          <span className="ipn-faint">
            Done — your notes come in on their own from now on. Want them twice a day? Make a second automation the same way at a
            different time.
          </span>
        </li>
      </ol>
      <p className="ipn-faint">
        Good to know: locked notes can&apos;t be read by Shortcuts, so they never leave your phone. To keep a whole folder private,
        that&apos;s the one time you need <b>Add Filter</b> in step 3 — set it to <b>Folder</b> · <b>is not</b> · that folder. Sending
        a note twice never makes a duplicate, and nothing happens to any note until you tap Approve here.
      </p>
    </section>
  );
}
