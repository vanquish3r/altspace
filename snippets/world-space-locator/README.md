# World Space Locator — Altspace / Banter Snippet

A spawnable 3D world-space coordinate & rotation locator pedestal for world builders. Grab the hovering AltspaceVR logo on the pedestal to spawn up to 10 interactive locators with live world-space position/rotation telemetry, axis-locked drag handles, and a pedestal **Delete All** control.

## Quick Use

### Option 1: Via `BSSnippet` in Unity (once registered on altvr.app)
1. Create an empty GameObject at `(0, 0, 0)` with rotation `(0, 0, 0)` and scale `(1, 1, 1)`.
2. Click **Add Component > BS > Snippet**.
3. Enter the slug `locator` and press Enter.
4. Adjust **Position** (default `0 0 3`) and **Rotation** (default `0 0 0`) in the Inspector, or drag the Scene view position handle.

### Option 2: Paste directly into `Assets/WebRoot/index.html`
Add the following inside `<body>` (between `<!-- snippet section -->` and `<!-- end snippet section -->` if using Unity's `BSSnippet` sync):

```html
<bs-snippet name="locator" title="World Space Locator"
  description="Spawnable 3D world-space coordinate and rotation locator gizmo pedestal with live telemetry, axis-locked drag handles, and delete-all."
  script="https://vanquish3r.github.io/altspace/snippets/world-space-locator/world-space-locator.js"
  single="true"
  position="0 0 3"
  rotation="0 0 0"
  animation="on">
  <bs-gizmo type="position" attribute="position" />
  <bs-gizmo type="plane" attribute="position" size="0.8 0.8" rotation="90 0 0" />
</bs-snippet>
```

## Settings

| Attribute | Default | Description |
|-----------|---------|-------------|
| `position` | `0 0 3` | World position (`x y z`) of the spawner pedestal. |
| `rotation` | `0 0 0` | World Euler rotation in degrees (`x y z`) of the spawner pedestal. |
| `animation` | `on` | Whether the pedestal locator's slow tumble starts on. Set `off` to start it still; visitors can still switch it on with the pedestal's **ANIMATION** button (local to each person). |

## Rebuilding the AssetBundles

In Unity, run **Tools > World Space Locator > Build Snippet Bundles** to regenerate:
- `snippets/world-space-locator/world-space-locator-windows.bundle` (PCVR / Desktop)
- `snippets/world-space-locator/world-space-locator-android.bundle` (Quest / Android)
