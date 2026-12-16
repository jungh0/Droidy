import React from "react";

/**
 * Pure gallery-white (#fafafa) canvas matching liquidglass.onemorethink.dev/docs.
 * Lets the WebGL2 glass controls, shadows, and typography breathe with zero visual clutter.
 */
export const LiquidBackdrop: React.FC = () => (
  <div className="pointer-events-none fixed inset-0 z-0 bg-[#fafafa]" />
);
