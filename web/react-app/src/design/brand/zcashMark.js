// The official Zcash brandmark, as geometry.
//
// The files in ./zcash-official are the media kit's, unchanged. They colour
// the mark with a style attribute, which the site's Content-Security-Policy
// (style-src 'self') does not apply. So a component draws the same path and
// sets the fill as an attribute. The path below is copied from those files
// and a test keeps it identical: the mark is never redrawn.
export const ZCASH_MARK_VIEWBOX = "270 270 540 540";

export const ZCASH_MARK_PATH =
  "m270,540c0-148.9,121.1-270,270-270s270,121.1,270,270-121.1,270-270,270-270-121.1-270-270Zm366.31-125.3v41.09l-114.28,155h114.28v54.5h-73.67v45.16h-45.28v-45.16h-73.67v-41.09l114.16-155h-114.16v-54.5h73.67v-45.28h45.28v45.28h73.67Z";

// The Z is a hole in the disc: the path only reads right with this rule.
export const ZCASH_MARK_FILL_RULE = "evenodd";
