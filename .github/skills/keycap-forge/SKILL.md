---
name: keycap-forge
description: Design, preview, and build a personalized 3D-printable Cherry MX keycap. Use for keycap requests, theme selection, keycap previews, STL generation, or "build my keycap" workshop prompts.
---

# Keycap Forge

Turns a name and a theme into a real, 3D-printable keycap.

## Your keycap

This is the only block you edit. Change the two values, save the file, and the
live preview updates on its own.

```yaml
owner: Carlotta
theme: ripple
capColor: "#C13AD6"
motif: bolt
```

## Themes

Pick exactly one `theme` id from this list:

| id | cap | legend |
| --- | --- | --- |
| `debug-duck` | yellow | burnt-orange duck |
| `ripple` | violet | mint ripple |
| `midnight` | midnight navy | lilac constellation |

## Optional tweaks

The two lines above are all the workshop demo needs. If you want to go further,
you can add any of these optional keys to the same yaml block. They apply to the
selected theme only; leave them out for the standard look.

```yaml
capColor: "#6C4FD0"     # any #RRGGBB hex for the cap
legendColor: "#C9A9FF"  # any #RRGGBB hex for the legend/motif
motif: bolt             # one motif id from the library below
```

Motif ids: `duck`, `ripple`, `constellation`, `bolt`, `heart`, `sparkle`. The
cap shape itself never changes — only its colours and which small motif sits on
top.

## Workflow

1. Read `owner` and `theme` from the YAML block above.
2. If the participant's prompt names a different owner or theme, write it into
   that block first, then continue. The block is the source of truth.
3. Validate the theme id. It must match one of the three ids exactly.
4. If it does not match, do not guess and do not fuzzy-match. Show the three
   valid ids and ask the participant to choose one.
5. Run `npm run build`.
6. Read `out/manifest.json` and report the exact `.stl` filename for the
   selected theme.
7. Tell the participant the file is in `out/` and can be downloaded from there.

## Guardrails

- Never edit `keycap.js` or change its geometry operations.
- Never change motif winding, the spherical emboss intersection, or plate
  construction.
- Never add remote services, authentication, or CDN assets.
- Keep every step local and use the vendored three.js preview.
- If the build fails, report the exact error and help fix the YAML block.
