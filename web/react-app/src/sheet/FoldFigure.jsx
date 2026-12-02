// How to fold the sheet, drawn instead of described.
// Steps 1 and 2 show the paper from the side, with the address and the
// phrase marked: the phrase ends up between two layers. Step 3 shows the
// folded paper from the front, taped on both sides and signed over the tape.

const LABEL = { fontFamily: "Sora, sans-serif", fontSize: 5.4, fill: "currentColor", stroke: "none" };

// A label beside the drawing has `room` units. A word too wide for it is
// set smaller instead of running out of the figure. A letter of the label
// typeface takes about 3.1 units at the base size.
export function fitFontSize(text, room, base = 5.4) {
  const width = [...String(text)].length * 3.1;
  return width > room ? Number(((base * room) / width).toFixed(2)) : base;
}

function FoldFigure({ step, label, addressLabel = "", phraseLabel = "" }) {
  if (step === 3) {
    return (
      <svg viewBox="0 0 84 38" role="img" aria-label={label}>
        <g fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">
          <rect x="12" y="6" width="60" height="26" rx="1" />
          <circle cx="26" cy="19" r="7.5" />
          <rect x="54" y="13.5" width="11" height="11" />
          <path d="M38 15.5H49M38 19H49M38 22.5H46" strokeWidth=".9" />
          <rect x="7" y="10" width="10" height="18" rx="1" fill="currentColor" fillOpacity=".16" />
          <rect x="67" y="10" width="10" height="18" rx="1" fill="currentColor" fillOpacity=".16" />
          <path
            d="M8.6 21c1.5-4 2.5 2.4 4-.8s2.1 1.6 3.6-1.6M68.6 21c1.5-4 2.5 2.4 4-.8s2.1 1.6 3.6-1.6"
            strokeWidth=".9"
          />
        </g>
      </svg>
    );
  }

  const second = step === 2;
  return (
    <svg viewBox={second ? "14 3 74 38" : "0 3 84 36"} role="img" aria-label={label}>
      <g fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M34 16H64" />
        <path d="M64 16A3 3 0 0 1 64 22" />
        <g transform="rotate(180 64 19)">
          <path d="M64 16H94" />
          <path className="f-secret" d="M68 13.4H90" strokeWidth="2.2" />
          <g transform={second ? "rotate(-180 94 13)" : undefined}>
            <path d="M94 16H124" />
          </g>
        </g>
        {second && <path d="M34 22A3 3 0 0 0 34 28" />}
        {second ? (
          <>
            <path d="M26.5 19C19 22 20 31 28 33.2M28 33.2l-4.3-.7M28 33.2l-1.7-3.9" strokeWidth="1" />
            <path d="M61.5 24.4H68" strokeWidth=".7" />
            <text x="49" y="11.4" textAnchor="middle" {...LABEL}>
              {addressLabel}
            </text>
            <text x="69.6" y="26.2" {...LABEL} fontSize={fitFontSize(phraseLabel, 18)}>
              {phraseLabel}
            </text>
          </>
        ) : (
          <>
            <path d="M72 10.5C80 14 80 24 71.5 28M71.5 28l4.4-.4M71.5 28l2.4-3.7" strokeWidth="1" />
            <text x="49" y="11.4" textAnchor="middle" {...LABEL}>
              {addressLabel}
            </text>
            <text x="49" y="33.6" textAnchor="middle" {...LABEL}>
              {phraseLabel}
            </text>
          </>
        )}
      </g>
    </svg>
  );
}

export default FoldFigure;
