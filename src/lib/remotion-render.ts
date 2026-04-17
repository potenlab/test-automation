import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import type { TestRunProps } from "@/remotion/types";

const FPS = 30;

declare global {
  // eslint-disable-next-line no-var
  var __remotionBundlePromise: Promise<string> | undefined;
}

async function getBundle(): Promise<string> {
  if (!global.__remotionBundlePromise) {
    global.__remotionBundlePromise = bundle({
      entryPoint: path.join(process.cwd(), "src/remotion/index.ts"),
      webpackOverride: (c) => c,
    });
  }
  return global.__remotionBundlePromise;
}

export async function renderTestRunVideo(args: {
  props: TestRunProps;
  outPath: string;
}): Promise<void> {
  const serveUrl = await getBundle();

  const composition = await selectComposition({
    serveUrl,
    id: "TestRun",
    inputProps: args.props as unknown as Record<string, unknown>,
  });

  await renderMedia({
    serveUrl,
    composition: {
      ...composition,
      durationInFrames: Math.max(args.props.totalFrames, 1),
      fps: FPS,
      width: composition.width,
      height: composition.height,
    },
    codec: "h264",
    outputLocation: args.outPath,
    inputProps: args.props as unknown as Record<string, unknown>,
    overwrite: true,
    imageFormat: "jpeg",
    jpegQuality: 85,
    concurrency: null,
  });
}

export function secondsToFrames(seconds: number): number {
  return Math.max(45, Math.round(seconds * FPS));
}
