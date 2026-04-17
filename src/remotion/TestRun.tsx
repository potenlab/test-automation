import React from "react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { TestRunProps, StepProps } from "./types";

export const TestRun: React.FC<TestRunProps> = ({ steps, testName, testId }) => {
  let offset = 0;
  return (
    <AbsoluteFill style={{ backgroundColor: "#09090b", fontFamily: "system-ui, sans-serif" }}>
      {steps.map((step) => {
        const start = offset;
        offset += step.durationFrames;
        return (
          <Sequence
            key={step.stepIndex}
            from={start}
            durationInFrames={step.durationFrames}
          >
            <StepScene step={step} stepCount={steps.length} testName={testName} testId={testId} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

const StepScene: React.FC<{
  step: StepProps;
  stepCount: number;
  testName: string;
  testId: string;
}> = ({ step, stepCount, testName, testId }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  const entry = spring({
    frame,
    fps,
    config: { damping: 200, stiffness: 100, mass: 0.6 },
  });
  const cardSlide = interpolate(entry, [0, 1], [40, 0]);
  const cardOpacity = interpolate(entry, [0, 1], [0, 1]);

  const accent =
    step.status === "failed" ? "#f87171" : step.status === "passed" ? "#2dd4bf" : "#facc15";

  const progress = step.stepIndex / Math.max(stepCount - 1, 1);

  return (
    <AbsoluteFill>
      <AbsoluteFill>
        <Img
          src={step.screenshotUrl}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            objectPosition: "center top",
            backgroundColor: "#000",
          }}
        />
      </AbsoluteFill>

      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(9,9,11,0.85) 0%, rgba(9,9,11,0) 25%, rgba(9,9,11,0) 60%, rgba(9,9,11,0.92) 100%)",
        }}
      />

      <div
        style={{
          position: "absolute",
          top: 32,
          left: 40,
          right: 40,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          color: "#e4e4e7",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div
            style={{
              width: 14,
              height: 14,
              borderRadius: 9999,
              background: accent,
              boxShadow: `0 0 16px ${accent}`,
            }}
          />
          <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: 0.5 }}>
            {testId} · {testName}
          </div>
        </div>
        <div
          style={{
            fontSize: 18,
            padding: "6px 14px",
            borderRadius: 999,
            border: "1px solid rgba(255,255,255,0.12)",
            background: "rgba(0,0,0,0.35)",
            color: "#a1a1aa",
          }}
        >
          Step {step.stepIndex + 1} / {stepCount}
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          left: 40,
          right: 40,
          bottom: 64,
          display: "flex",
          flexDirection: "column",
          gap: 14,
          transform: `translateY(${cardSlide}px)`,
          opacity: cardOpacity,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            color: accent,
            textTransform: "uppercase",
            fontSize: 14,
            letterSpacing: 2,
            fontWeight: 600,
          }}
        >
          <StatusGlyph status={step.status} color={accent} />
          {step.status === "passed"
            ? "Step passed"
            : step.status === "failed"
              ? "Step failed"
              : step.status}
        </div>
        <div
          style={{
            fontSize: 36,
            lineHeight: 1.25,
            color: "#fafafa",
            fontWeight: 700,
            maxWidth: width - 120,
          }}
        >
          {step.description}
        </div>
        <div
          style={{
            fontFamily:
              "ui-monospace, 'SF Mono', Menlo, Monaco, 'Cascadia Mono', monospace",
            fontSize: 20,
            color: "rgba(244,244,245,0.75)",
            background: "rgba(0,0,0,0.45)",
            border: "1px solid rgba(255,255,255,0.08)",
            padding: "10px 16px",
            borderRadius: 10,
            display: "inline-block",
            maxWidth: "100%",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          $ agent-browser {step.command}
        </div>
        {step.status === "failed" && step.errorMessage && (
          <div
            style={{
              fontFamily:
                "ui-monospace, 'SF Mono', Menlo, Monaco, 'Cascadia Mono', monospace",
              fontSize: 16,
              color: "#fecaca",
              background: "rgba(127,29,29,0.55)",
              border: "1px solid rgba(248,113,113,0.45)",
              padding: "10px 16px",
              borderRadius: 10,
              maxWidth: "100%",
              whiteSpace: "pre-wrap",
              maxHeight: 140,
              overflow: "hidden",
            }}
          >
            {step.errorMessage.slice(0, 300)}
          </div>
        )}
      </div>

      <div
        style={{
          position: "absolute",
          left: 40,
          right: 40,
          bottom: 32,
          height: 4,
          borderRadius: 2,
          background: "rgba(255,255,255,0.08)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${(progress + 1 / stepCount) * 100}%`,
            background: "#2dd4bf",
            borderRadius: 2,
            transition: "width 0.3s ease",
          }}
        />
      </div>

      <div
        style={{
          position: "absolute",
          right: 40,
          bottom: 46,
          fontSize: 14,
          color: "rgba(161,161,170,0.6)",
        }}
      >
        {height}×{width} · rendered by Remotion
      </div>
    </AbsoluteFill>
  );
};

const StatusGlyph: React.FC<{ status: StepProps["status"]; color: string }> = ({
  status,
  color,
}) => {
  if (status === "passed") {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={3}>
        <path d="m5 12 5 5L20 7" />
      </svg>
    );
  }
  if (status === "failed") {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={3}>
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
      <circle cx="12" cy="12" r="9" />
    </svg>
  );
};
