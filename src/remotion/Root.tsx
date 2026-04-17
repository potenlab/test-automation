import React from "react";
import { Composition } from "remotion";
import { TestRun } from "./TestRun";
import { TestRunCompositionSchema, TestRunProps } from "./types";

const DEFAULT_PROPS: TestRunProps = {
  testId: "TC000",
  testName: "Preview composition",
  baseUrl: null,
  totalFrames: 120,
  steps: [
    {
      stepIndex: 0,
      description: "Open the login page",
      command: "open https://example.com",
      status: "passed",
      screenshotUrl: "https://placehold.co/1280x720/09090b/2dd4bf?text=Preview",
      durationFrames: 60,
      errorMessage: null,
    },
    {
      stepIndex: 1,
      description: "Click submit",
      command: "find role button click --name Submit",
      status: "passed",
      screenshotUrl: "https://placehold.co/1280x720/09090b/2dd4bf?text=Preview+2",
      durationFrames: 60,
      errorMessage: null,
    },
  ],
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="TestRun"
        component={TestRun}
        schema={TestRunCompositionSchema}
        defaultProps={DEFAULT_PROPS}
        durationInFrames={DEFAULT_PROPS.totalFrames}
        fps={30}
        width={1280}
        height={720}
        calculateMetadata={async ({ props }) => ({
          durationInFrames: Math.max(props.totalFrames, 1),
        })}
      />
    </>
  );
};
