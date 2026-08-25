# Brand assets

- `looter-logo.png` — the original 1254×1254 artwork, light composited over
  pure black with no alpha channel. Source of truth; not served to the app.
- `looter-mark-256.png` — the asset the UI actually uses. Derived from the
  original by treating it as premultiplied-over-black: alpha is the brightest
  channel and the colour is unpremultiplied, which recovers real transparency
  including the soft bloom. Cropped square to the solid mark plus 22% headroom,
  since the raw glow halo is far too wide to crop to and would shrink the chain
  to nothing at header sizes.
- `looter-apple-icon.png` — 180×180 on an opaque `#0b0d0c` tile. Apple touch
  icons cannot be SVG and are composited on an opaque background regardless.

To regenerate the derived assets after changing the original, re-run the keying
step described above; the bloom must stay baked into the asset, so components
must not add their own drop-shadow.
