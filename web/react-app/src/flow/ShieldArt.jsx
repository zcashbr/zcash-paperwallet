import { useId } from "react";
import { ZCASH_MARK_FILL_RULE, ZCASH_MARK_PATH } from "../design/brand/zcashMark";

// The shield as a picture: what the molecules become, for a browser that
// draws no WebGL (the Tor Browser at its safest level, among others). The
// outline is the shader's own (see shield2 in molecules/shader.js); the
// mark is the official one. Colours are attributes: the page's security
// policy allows no inline style.
function ShieldArt() {
  const id = useId().replace(/:/g, "");
  // The shader's outline in its units, upside down for SVG: a straight top
  // edge, and two arcs of radius 1.195 that meet in the point below.
  const outline =
    "M-0.432 -0.55H0.432A1.195 1.195 0 0 1 0 0.7A1.195 1.195 0 0 1 -0.432 -0.55Z";
  return (
    <svg className="shield-art" viewBox="-0.6 -0.65 1.2 1.42" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFE08A" />
          <stop offset="0.5" stopColor="#F4B728" />
          <stop offset="1" stopColor="#9A6A00" />
        </linearGradient>
      </defs>
      <path d={outline} fill={`url(#${id}-gold)`} stroke="#FFE7A3" strokeWidth="0.018" />
      <circle cx="0" cy="-0.03" r="0.3" fill="none" stroke="#7A5200" strokeWidth="0.022" />
      <svg x="-0.27" y="-0.3" width="0.54" height="0.54" viewBox="270 270 540 540">
        <path d={ZCASH_MARK_PATH} fillRule={ZCASH_MARK_FILL_RULE} fill="#B88A1E" />
      </svg>
    </svg>
  );
}

export default ShieldArt;