import React, { type CSSProperties, type ReactNode } from "react";
import {
  AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence,
  interpolate, staticFile, useCurrentFrame,
} from "remotion";

export const fps = 30;
export const duration = 60;

const palette = {
  ink: "#12203c",
  muted: "#4c6081",
  paper: "#edf2fb",
  blue: "#1655ef",
  pale: "#bfd2ff",
  dark: "#0b1428",
  white: "#ffffff",
};

type Cue = readonly [start: number, end: number, text: string];

const introCues: Cue[] = [
  [0.03, 2.4, "If you’re watching this, you’ve probably\ngiven a presentation"],
  [2.4, 5.58, "before, whether it’s a pitch to an investor,\na demo for a customer,"],
  [5.67, 6.98, "or even just a project for school."],
  [7.34, 10.28, "The moment you step away from your laptop,\nyou lose control of it, right?"],
  [10.43, 13.7, "So if you need to pull up a spreadsheet,\nor open a file, or fix a slide,"],
  [13.9, 16.60, "you’re either walking back to your keyboard\nor you need someone sitting"],
  [16.60, 17.96, "at it already to do it for you."],
];
const introDecklinCues: Cue[] = [
  [0.06, 3.73, "Decklin is your personal pitching companion,\nbuilt on VoiceOS,"],
  [3.73, 5.92, "that works alongside you while you present."],
];

const stageCues: Cue[] = [
  [0.58, 4.5, "Say, “Decklin, go to traction,”\nand the stage jumps to the right slide."],
  [4.5, 8.28, "Say, “Open the metrics,”\nand the sheet comes up."],
];
const notesCues: Cue[] = [
  [0.46, 5.95, "After the pitch, Decklin writes up the discussion,\nflags open questions, and tracks time per slide."],
  [5.95, 9.86, "Voice commands stay out of\nthe downloadable transcript."],
];
const fixesCues: Cue[] = [
  [0.48, 3.6, "Unanswered questions can become\nsuggested slide edits."],
  [3.6, 6.48, "Review each suggestion\nand apply it when you’re ready."],
];

const entered = (frame: number) =>
  interpolate(frame, [0, 15], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

function Brand({ light = false }: { light?: boolean }) {
  return (
    <div style={{
      position: "absolute", top: 54, left: 76,
      display: "flex", gap: 15, alignItems: "center",
      color: light ? palette.white : palette.ink,
      fontSize: 32, fontWeight: 750, letterSpacing: -1.2,
    }}>
      <Img src={staticFile("logo.png")} style={{ width: 48, height: 48, borderRadius: 12 }} />
      Decklin
    </div>
  );
}

function Captions({ cues, dark = false }: { cues: Cue[]; dark?: boolean }) {
  const time = useCurrentFrame() / fps;
  const cue = cues.find(([from, to]) => time >= from && time < to);
  if (!cue) return null;
  return (
    <div style={{
      position: "absolute", bottom: 37, left: 0, right: 0, textAlign: "center",
    }}>
      <div style={{
        display: "inline-block", minWidth: 610, padding: "13px 25px",
        borderRadius: 13, background: dark ? "#ffffff" : "#101c34",
        color: dark ? palette.ink : palette.white, whiteSpace: "pre-line",
        fontSize: 29, fontWeight: 590, lineHeight: 1.22,
        boxShadow: "0 12px 35px #0a163218",
      }}>
        {cue[2]}
      </div>
    </div>
  );
}

function TitleCard({ closing = false }: { closing?: boolean }) {
  const frame = useCurrentFrame();
  const progress = entered(frame);
  return (
    <AbsoluteFill style={{ background: palette.dark, color: palette.white }}>
      <AbsoluteFill style={{
        background: "radial-gradient(ellipse at 79% 46%, #12399c 0%, #101d44 34%, #0b1428 70%)",
      }} />
      <Brand light />
      <div style={{
        position: "absolute", right: 100, top: 169, width: 725, height: 725,
        opacity: progress, transform: `scale(${0.95 + progress * 0.05})`,
      }}>
        <Img src={staticFile("logo.png")} style={{
          width: "100%", height: "100%", borderRadius: 160,
          maskImage: "radial-gradient(ellipse at center, black 47%, transparent 73%)",
        }} />
      </div>
      <div style={{
        position: "absolute", top: 292, left: 120, width: 1040,
        transform: `translateY(${(1 - progress) * 24}px)`, opacity: progress,
      }}>
        <div style={{
          color: palette.pale, fontSize: 28, fontWeight: 650,
          letterSpacing: 3.2, marginBottom: 25,
        }}>
          {closing ? "TERMINALX26" : "VOICE-CONTROLLED PRESENTATIONS"}
        </div>
        <div style={{ fontSize: 111, fontWeight: 780, letterSpacing: -7, lineHeight: 0.99 }}>
          {closing ? <>Present with<br />Decklin.</> : <>Step away from<br />the keyboard.</>}
        </div>
        <div style={{ fontSize: 38, marginTop: 34, color: "#dae4ff" }}>
          {closing ? "Control the stage. Leave with notes." : "Your voice runs the stage."}
        </div>
      </div>
    </AbsoluteFill>
  );
}

function Presenter({ reveal = false }: { reveal?: boolean }) {
  const frame = useCurrentFrame();
  const time = frame / fps;
  const progress = entered(frame);
  const beat = reveal
    ? { title: "Meet Decklin.", body: "A voice-controlled pitch assistant built on VoiceOS." }
    : time < 7.1
      ? { title: "You know the setup.", body: "An investor pitch. A customer demo. A room full of people." }
      : time < 10.4
        ? { title: "Then you leave the laptop.", body: "The controls stay with the keyboard." }
        : { title: "Show me the numbers.", body: "Opening a sheet or fixing a slide breaks your flow." };

  return (
    <AbsoluteFill style={{ background: palette.dark, color: palette.white }}>
      <Brand light />
      <div style={{ position: "absolute", top: 204, left: 76, width: 487, opacity: progress }}>
        <div style={{ height: 5, width: 67, background: "#5d8aff", borderRadius: 3, marginBottom: 27 }} />
        <div style={{ fontSize: 73, fontWeight: 770, letterSpacing: -4, lineHeight: 0.99 }}>
          {beat.title}
        </div>
        <div style={{ fontSize: 32, lineHeight: 1.28, color: "#c6d3f0", marginTop: 28 }}>
          {beat.body}
        </div>
      </div>
      <div style={{
        position: "absolute", top: 204, left: 601, width: 1243, height: 655,
        overflow: "hidden", borderRadius: 22, border: "1px solid #839ac84d",
        background: "#f0f1f3", boxShadow: "0 34px 74px #0007", opacity: progress,
      }}>
        <OffthreadVideo
          src={staticFile(reveal ? "presenter-decklin.mp4" : "presenter-intro.mp4")}
          style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
        />
      </div>
      <Captions cues={reveal ? introDecklinCues : introCues} dark />
    </AbsoluteFill>
  );
}

function ProductScene({
  label, title, detail, children, cues, narration,
}: {
  label: string;
  title: string;
  detail: ReactNode;
  children: ReactNode;
  cues: Cue[];
  narration: string;
}) {
  const appearance = entered(useCurrentFrame());
  return (
    <AbsoluteFill style={{ background: palette.paper, color: palette.ink }}>
      <AbsoluteFill style={{
        background: "radial-gradient(ellipse at 70% 40%, white, #eef3fd 48%, #dbe6fc)",
      }} />
      <Brand />
      <div style={{
        position: "absolute", top: 66, right: 76, fontSize: 24,
        fontWeight: 680, color: palette.muted,
      }}>
        Fieldnote · Seed round
      </div>
      <div style={{
        position: "absolute", top: 213, left: 76, width: 432,
        opacity: appearance, transform: `translateY(${(1 - appearance) * 14}px)`,
      }}>
        <div style={{
          color: palette.blue, fontSize: 24, fontWeight: 750,
          letterSpacing: 2.8, textTransform: "uppercase", marginBottom: 23,
        }}>
          {label}
        </div>
        <div style={{ fontSize: 70, lineHeight: 1, letterSpacing: -3.8, fontWeight: 760 }}>
          {title}
        </div>
        <div style={{
          color: palette.muted, fontSize: 31, lineHeight: 1.26, marginTop: 27,
          whiteSpace: "pre-line",
        }}>
          {detail}
        </div>
      </div>
      <div style={{
        position: "absolute", top: 144, right: 76, width: 1303, height: 742,
        opacity: appearance, transform: `translateY(${(1 - appearance) * 13}px)`,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        {children}
      </div>
      <Sequence from={Math.round(cues[0][0] * fps)} layout="none">
        <Audio src={staticFile(narration)} />
      </Sequence>
      <Captions cues={cues} />
    </AbsoluteFill>
  );
}

const pane: CSSProperties = {
  background: palette.white, border: "1px solid #cbd7ed",
  borderRadius: 21, overflow: "hidden", boxShadow: "0 24px 64px #203a752b",
};

function Command({ children }: { children: ReactNode }) {
  return (
    <div style={{
      marginTop: 31, width: "fit-content", maxWidth: 430, padding: "15px 20px",
      border: "1px solid #b3c8ff", borderRadius: 12, background: "#f8faff",
      color: palette.blue, fontSize: 24, fontWeight: 670,
    }}>
      “{children}”
    </div>
  );
}

function Stage() {
  const frame = useCurrentFrame();
  const time = frame / fps;
  const metrics = time >= 5.8;
  const image = time < 2.35 ? "cover.png" : metrics ? "metrics.png" : "traction.png";
  return (
    <ProductScene label="On stage" title={metrics ? "Show the numbers." : "Jump to the right slide."}
      detail={<>{metrics ? "Open a linked sheet in the presentation." : "Move by topic as you talk."}
        <Command>{metrics || time >= 4.5 ? "Open the metrics" : "Decklin, go to traction"}</Command>
      </>} cues={stageCues} narration="stage.m4a">
      <div style={{ ...pane, width: "100%", aspectRatio: "16 / 9" }}>
        <Img src={staticFile(image)} style={{ width: "100%", display: "block" }} />
      </div>
    </ProductScene>
  );
}

function Notes() {
  const time = useCurrentFrame() / fps;
  return (
    <ProductScene label="After the pitch" title="Leave with notes."
      detail="Slide-by-slide takeaways, open questions, and a plain-text transcript download."
      cues={notesCues} narration="notes.m4a">
      <div style={{ ...pane, width: 818, display: "flex", alignItems: "center", flexDirection: "column" }}>
        <Img src={staticFile("notes-detail.png")}
          style={{ width: "100%", height: 499, objectFit: "cover", objectPosition: "top" }} />
        <div style={{ width: "100%", padding: "26px 43px 29px", background: palette.white }}>
          <Img src={staticFile("pacing.png")} style={{ width: "100%", display: "block" }} />
        </div>
      </div>
      {time > 6.7 && (
        <div style={{
          position: "absolute", top: 162, left: 700, padding: "10px 17px",
          background: palette.blue, color: palette.white, fontSize: 23,
          fontWeight: 650, borderRadius: 11, boxShadow: "0 10px 30px #1655ef51",
        }}>
          Voice commands filtered
        </div>
      )}
    </ProductScene>
  );
}

function Fixes() {
  return (
    <ProductScene label="Before the next pitch" title="Improve the deck."
      detail="Turn a question from the room into a concrete edit you can review."
      cues={fixesCues} narration="fixes.m4a">
      <div style={{
        ...pane, width: 1110, padding: 44, borderTop: `6px solid ${palette.blue}`,
      }}>
        <div style={{ fontSize: 25, fontWeight: 660, color: palette.muted, marginBottom: 21 }}>
          Fieldnote · Traction
        </div>
        <Img src={staticFile("fix.png")} style={{ width: "100%", display: "block" }} />
      </div>
    </ProductScene>
  );
}

export function DecklinDemo() {
  const scenes: Array<{ from: number; length: number; content: ReactNode }> = [
    { from: 0, length: 3, content: <TitleCard /> },
    { from: 3, length: 18, content: <Presenter /> },
    { from: 21, length: 6, content: <Presenter reveal /> },
    { from: 27, length: 10, content: <Stage /> },
    { from: 37, length: 11, content: <Notes /> },
    { from: 48, length: 8, content: <Fixes /> },
    { from: 56, length: 4, content: <TitleCard closing /> },
  ];

  return (
    <AbsoluteFill style={{
      fontFamily: "Arial, Helvetica, sans-serif", background: palette.dark, overflow: "hidden",
    }}>
      {scenes.map(({ from, length, content }) => (
        <Sequence key={from} from={from * fps} durationInFrames={length * fps}>
          {content}
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}
