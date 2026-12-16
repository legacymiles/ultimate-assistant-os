"use client";

// A creator's page: what they have published, and a follow button. Nothing
// private of theirs is here, and nothing that identifies them beyond the handle
// they publish under.

import { useEffect, useState } from "react";
import type { Styleprint } from "@/lib/image-studio/styleprint/types";
import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Screen } from "./StyleprintApp";
import { Count, Empty, FeatureRail, Lit, StyleCard } from "./parts";
import { Icon } from "./icons";
import { Marquee } from "@/components/magicui/marquee";
import { imageUrl } from "@/lib/image-studio/styleprint/images";

interface Data {
  creator: { id: string; handle: string; styles: number; uses: number; favorites: number; since: string | null; followers: number };
  styles: Styleprint[];
  following: boolean;
  isMe: boolean;
}

export function CreatorView({ api, go, id }: { api: StyleprintApi; go: (s: Screen) => void; id: string }) {
  const [data, setData] = useState<Data | null>(null);

  const { creator } = api;
  useEffect(() => {
    void creator(id).then((out) => out && setData(out));
  }, [id, creator]);

  if (!data) {
    return (
      <div className="panel">
        <div className="shimmer" style={{ height: 180 }} />
      </div>
    );
  }

  const follow = async () => {
    const out = await api.follow(id, !data.following);
    if (out) setData({ ...data, following: out.on, creator: { ...data.creator, followers: out.followers } });
  };

  // One picture per published style that has one, newest first.
  const ownShots = data.styles
    .filter((st) => st.examples.length > 0)
    .slice(0, 12)
    .map((st) => ({ id: st.id, name: st.name, src: imageUrl(st.examples[0].src, { style: st.id }, true) }));

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Creator</p>
          <h1 className="h1">{data.creator.handle}</h1>
          <p className="lede">
            {data.creator.styles} published {data.creator.styles === 1 ? "style" : "styles"} · {data.creator.uses} uses · {data.creator.favorites} favorites ·{" "}
<Count value={data.creator.followers} one="follower" />
            {data.creator.since ? ` · publishing since ${new Date(data.creator.since).toLocaleDateString(undefined, { month: "long", year: "numeric" })}` : ""}
          </p>
        </div>
        {data.isMe ? (
          <button className="btn" type="button" onClick={() => go({ at: "mine" })}>
            <Icon name="mine" />
            <span>This is you — open your library</span>
          </button>
        ) : (
          <button className="btn" data-primary={!data.following ? "" : undefined} type="button" aria-pressed={data.following} onClick={() => void follow()}>
            <Icon name="people" />
            <span>{data.following ? "Following" : "Follow"}</span>
          </button>
        )}
      </div>

      {/* Their actual work, moving, before any list of it. A creator page that
          opens on three numbers tells you nothing about what they make. */}
      {ownShots.length > 2 ? (
        <section className="section">
          <div className="section-head">
            <h2 className="h3">What {data.creator.handle} makes</h2>
            <p className="muted">Pictures generated with their published styles. Click one to open the style behind it.</p>
          </div>
          <Marquee className="strip [--duration:58s]" pauseOnHover repeat={3} data-component="@magicui/marquee">
            {ownShots.map(({ id, name, src }) => (
              <button key={`${id}-${src}`} type="button" className="strip-item" onClick={() => go({ at: "style", id })}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" loading="lazy" />
                <span>{name}</span>
              </button>
            ))}
          </Marquee>
        </section>
      ) : null}

      <FeatureRail
        page="creator"
        features={[
          { icon: "people", label: "Follow", line: "Their new styles show up on Explore for you", onClick: data.isMe ? undefined : () => void follow() },
          { icon: "eye", label: "Open a style", line: "See its full spec and generate with it" },
          { icon: "branch", label: "Remix", line: "Start your own from one of theirs" },
        ]}
      />

      <div className="notice">
        <Icon name="lock" />
        <p>
          <b>Only published work is here.</b> Private styles, drafts, reference pictures and generation history are never shown on anyone&rsquo;s page, including your own.
        </p>
      </div>

      {data.styles.length ? (
        <section className="section">
          <Lit label="published-work">
          <div className="grid">
            {data.styles.map((s) => (
              <StyleCard key={s.id} style={s} onOpen={(sid) => go({ at: "style", id: sid })} />
            ))}
          </div>
          </Lit>
        </section>
      ) : (
        <Empty
          title="Nothing published yet"
          line={data.isMe ? "Open one of your styles and press Publish to put it on Explore." : "This creator has not published a style yet. Follow them and their first one will show up."}
          icon="globe"
          primary={false}
        />
      )}
    </>
  );
}
