"use client";

// Magic UI "Pulsating Button" (magicui.design/r/pulsating-button), with the
// colour always given, so it needs none of the original's style observers.

import React from "react";
import "./pulsating-button.css";

export interface PulsatingButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  pulseColor: string;
  /** How long one pulse takes. */
  duration?: string;
  /** How far the pulse travels from the button. */
  distance?: string;
}

export function PulsatingButton({ className = "", children, pulseColor, duration = "1.5s", distance = "18px", style, ...props }: PulsatingButtonProps) {
  return (
    <button
      type="button"
      data-component="@magicui/pulsating-button"
      className={className}
      style={{ position: "relative", ...style, ["--pulse-color" as string]: pulseColor, ["--duration" as string]: duration, ["--distance" as string]: distance }}
      {...props}
    >
      {children}
      <span aria-hidden className="mui-pulse" />
    </button>
  );
}
