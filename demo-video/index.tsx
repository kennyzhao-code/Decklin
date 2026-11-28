import React from "react";
import { Composition, registerRoot } from "remotion";
import { DecklinDemo, fps, duration } from "./video";

const Root = () => (
  <Composition
    id="DecklinDemo"
    component={DecklinDemo}
    width={1920}
    height={1080}
    fps={fps}
    durationInFrames={duration * fps}
  />
);

registerRoot(Root);
