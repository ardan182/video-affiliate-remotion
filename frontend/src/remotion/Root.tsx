import React from "react";
import {
  Composition,
  staticFile,
  type CalculateMetadataFunction,
} from "remotion";
import { AffiliateVideo } from "./AffiliateVideo";
import { buildDefaultEditorConfig } from "./presets/presets";
import type { AffiliateVideoProps } from "./types";

const spikeProps: AffiliateVideoProps = {
  videoSrc: staticFile("spike/test.mp4"),
  voiceSrc: staticFile("spike/voice.wav"),
  width: 720,
  height: 1280,
  fps: 30,
  durationMs: 6000,
  sourceDurationMs: 6000,
  captions: {
    language: "id",
    durationMs: 6000,
    words: [
      { text: "Ini", startMs: 0, endMs: 500 },
      { text: "contoh", startMs: 500, endMs: 1100 },
      { text: "caption", startMs: 1100, endMs: 1700 },
      { text: "kata", startMs: 1700, endMs: 2200 },
      { text: "per", startMs: 2200, endMs: 2600 },
      { text: "kata", startMs: 2600, endMs: 3100 },
      { text: "untuk", startMs: 3100, endMs: 3600 },
      { text: "Remotion", startMs: 3600, endMs: 4400 },
      { text: "dan", startMs: 4400, endMs: 4700 },
      { text: "Whisper", startMs: 4700, endMs: 5600 },
    ],
    cues: [
      {
        startMs: 0,
        endMs: 2200,
        text: "Ini contoh caption kata",
        wordIndexes: [0, 1, 2, 3],
      },
      {
        startMs: 2200,
        endMs: 4400,
        text: "per kata untuk Remotion",
        wordIndexes: [4, 5, 6, 7],
      },
      {
        startMs: 4400,
        endMs: 6000,
        text: "dan Whisper",
        wordIndexes: [8, 9],
      },
    ],
  },
  editor: buildDefaultEditorConfig("clean-bold"),
};

const calculateMetadata: CalculateMetadataFunction<
  AffiliateVideoProps
> = ({ props }) => {
  const fps = props.fps || 30;
  return {
    fps,
    width: props.width,
    height: props.height,
    durationInFrames: Math.max(
      1,
      Math.round((props.durationMs / 1000) * fps),
    ),
  };
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="AffiliateVideo"
      component={AffiliateVideo}
      durationInFrames={180}
      fps={30}
      width={720}
      height={1280}
      defaultProps={spikeProps}
      calculateMetadata={calculateMetadata}
    />
  );
};
