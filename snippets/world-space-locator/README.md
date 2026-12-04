# World Space Locator — Altspace / Banter Snippet

A spawnable 3D world-space coordinate & rotation locator pedestal for world builders. Grab the hovering AltspaceVR logo on the pedestal to spawn up to 10 interactive locators with live world-space position/rotation telemetry, axis-locked drag handles, and a pedestal **Delete All** control.

## Quick Use

### Option 1: Via `BSSnippet` in Unity (once registered on altvr.app)
1. Create an empty GameObject at `(0, 0, 0)` with rotation `(0, 0, 0)` and scale `(1, 1, 1)`.
2. Click **Add Component > BS > Snippet**.
3. Enter the slug `world-space-locator` and press Enter.
4. Adjust **Position** (default `0 0 3`) and **Rotation** (default `0 0 0`) in the Inspector, or drag the Scene view position handle.

### Option 2: Paste directly into `Assets/WebRoot/index.html`
Add the following inside `<body>` (between `<!-- snippet section -->` and `<!-- end snippet section -->` if using Unity's `BSSnippet` sync):

```html
<bs-snippet name="world-space-locator" title="World Space Locator"
  description="Spawnable 3D world-space coordinate and rotation locator gizmo pedestal with live telemetry, axis-locked drag handles, and delete-all."
  script="https://vanquish3r.github.io/vanquish3r-altspace/snippets/world-space-locator/world-space-locator.js"
  single="true"
  position="0 0 3"
  rotation="0 0 0">
  <bs-gizmo type="position" attribute="position" />
  <bs-gizmo type="box" attribute="position" size="0.8 1.6 0.8" />
</bs-snippet>
```

## Settings

| Attribute | Default | Description |
|-----------|---------|-------------|
| `position` | `0 0 3` | World position (`x y z`) of the spawner pedestal. |
| `rotation` | `0 0 0` | World Euler rotation in degrees (`x y z`) of the spawner pedestal. |

## Rebuilding the AssetBundles

In Unity, run **Tools > World Space Locator > Build Snippet Bundles** to regenerate:
- `snippets/world-space-locator/world-space-locator-windows.bundle` (PCVR / Desktop)
- `snippets/world-space-locator/world-space-locator-android.bundle` (Quest / Android)
