"use client";

import Spline from "@splinetool/react-spline/next";

type SplineSceneProps = {
  scene: string;
  className?: string;
  label?: string;
};

/** Reusable Spline scene for pages built with the Next.js App Router. */
export default function SplineScene({
  scene,
  className,
  label = "Scena 3D interattiva",
}: SplineSceneProps) {
  return (
    <div
      aria-label={label}
      className={className}
      role="region"
      style={{ minHeight: 320, width: "100%" }}
    >
      <Spline scene={scene} />
    </div>
  );
}
