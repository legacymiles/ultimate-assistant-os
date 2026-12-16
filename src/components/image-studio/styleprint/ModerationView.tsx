"use client";

// The studio owner's queue. Reports in, a decision out: keep it up, or take it
// down. Taking down hides a style from everyone but its creator; it never
// deletes their work.

import { useCallback, useEffect, useState } from "react";
import type { Report, Styleprint } from "@/lib/image-studio/styleprint/types";
import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Screen } from "./StyleprintApp";
import { Count, Empty, FeatureRail, Lit } from "./parts";
import { Icon } from "./icons";

export function ModerationView({ api, go }: { api: StyleprintApi; go: (s: Screen) => void }) {
  const [status, setStatus] = useState<"open" | "kept" | "removed" | "all">("open");
  const [data, setData] = useState<{ reports: Report[]; styles: Styleprint[] } | null>(null);

  const { queue } = api;
  const load = useCallback(
    async (next: typeof status) => {
      const out = await queue(next);
      if (out) setData(out);
    },
    [queue],
  );

  useEffect(() => {
    void load(status);
  }, [status, load]);

  if (!api.me?.owner) {
    return <Empty title="Reports are the studio owner's" line="This queue decides whether other people's published work stays visible, so it is owner-only." icon="lock" />;
  }

  const decide = async (reportId: string, decision: "keep" | "remove") => {
    const out = await api.decide(reportId, decision);
    if (out) void load(status);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Moderation</p>
          <h1 className="h1">Reported styles</h1>
          {data ? (
            <p className="counts">
              <Count value={data.reports.length} one="report" /> in this view
            </p>
          ) : null}
          <p className="lede">
            Taking a style down hides it from Explore and from everyone but its creator, who still sees it in their library marked as taken down. It is never deleted — destroying
            someone&rsquo;s work is theirs to do.
          </p>
        </div>
      </div>

      <FeatureRail
        page="moderation"
        features={[
          { icon: "check", label: "Keep it up", line: "Closes the report, nothing changes" },
          { icon: "flag", label: "Take it down", line: "Off Explore; its creator keeps it" },
          { icon: "eye", label: "Open the style", line: "Read its spec before deciding" },
        ]}
      />

      <div className="pills" role="tablist" aria-label="Which reports">
        {(["open", "removed", "kept", "all"] as const).map((s) => (
          <button key={s} type="button" role="tab" className="pill" aria-selected={status === s} onClick={() => setStatus(s)}>
            {s === "open" ? "Open" : s === "removed" ? "Taken down" : s === "kept" ? "Kept up" : "Everything"}
          </button>
        ))}
      </div>

      {!data ? (
        <div className="shimmer" style={{ height: 180 }} />
      ) : !data.reports.length ? (
        <Empty
          title={status === "open" ? "Nothing reported" : "Nothing here"}
          line="When someone reports a published style, it lands here with their reason. Until then there is nothing to decide."
          icon="flag"
          action="See what is published"
          onAction={() => go({ at: "explore" })}
        />
      ) : (
        <Lit label="report-queue">
        <div className="spec">
          {data.reports.map((r) => {
            const style = data.styles.find((s) => s.id === r.styleprintId);
            return (
              <div className="spec-row" key={r.id}>
                <div className="spec-label">
                  <b>{r.reason}</b>
                  <i>{new Date(r.createdAt).toLocaleDateString()}</i>
                </div>
                <div className="spec-text">
                  <p>
                    <b>{r.styleprintName}</b>
                    {style ? ` · by ${style.creator}${style.removed ? " · already taken down" : ""}` : " · the style has since been deleted"}
                  </p>
                  {r.note ? <p className="muted">&ldquo;{r.note}&rdquo;</p> : null}
                  <div className="row row-actions">
                    {style ? (
                      <button className="btn btn-sm" type="button" onClick={() => go({ at: "style", id: style.id })}>
                        <Icon name="eye" size={16} />
                        <span>Open the style</span>
                      </button>
                    ) : null}
                    {r.status === "open" ? (
                      <>
                        <button className="btn btn-sm" type="button" onClick={() => void decide(r.id, "keep")}>
                          <Icon name="check" size={16} />
                          <span>Keep it up</span>
                        </button>
                        <button className="btn btn-sm" data-danger type="button" onClick={() => void decide(r.id, "remove")}>
                          <Icon name="flag" size={16} />
                          <span>Take it down</span>
                        </button>
                      </>
                    ) : (
                      <span className="tag">{r.status === "removed" ? "Taken down" : "Kept up"}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        </Lit>
      )}
    </>
  );
}
