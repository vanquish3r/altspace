(() => {
  const DEFAULT_NAMES = ["locator", "world-space-locator"];
  const DEFAULT_POSITION = [0, 0, 3];
  const DEFAULT_ROTATION = [0, 0, 0];
  const FALLBACK_SCRIPT_URL =
    "https://vanquish3r.github.io/altspace/snippets/world-space-locator/world-space-locator.js";

  const scriptSrc =
    (document.currentScript && document.currentScript.src) || FALLBACK_SCRIPT_URL;
  const baseUrl = new URL("./", scriptSrc).href;
  const windowsBundleUrl = new URL("world-space-locator-windows.bundle", baseUrl).href;
  const androidBundleUrl = new URL("world-space-locator-android.bundle", baseUrl).href;

  function parseVec3(raw, fallback) {
    if (typeof raw === "string" && raw.trim().length > 0) {
      const parts = raw.trim().split(/\s+/).map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) {
        return new BS.Vector3(parts[0], parts[1], parts[2]);
      }
    }
    return new BS.Vector3(fallback[0], fallback[1], fallback[2]);
  }

  const handler = {
    async mount(el, ctx) {
      const position = parseVec3(el.getAttribute("position"), DEFAULT_POSITION);
      const rotation = parseVec3(el.getAttribute("rotation"), DEFAULT_ROTATION);

      await ctx.root.SetTransform({
        localPosition: position,
        localEulerAngles: rotation,
      });

      await ctx.root.AddComponent(
        new BS.AssetBundle(
          windowsBundleUrl, // Windows (PCVR / Desktop)
          "",               // macOS
          "",               // Linux
          androidBundleUrl, // Android / Quest
          "",               // iOS
          "",               // visionOS
          false,            // isScene
          false             // legacyShaderFix
        )
      );

      await ctx.root.AddComponent(new BS.KitItem("*"));

      listenForConsoleKey();
      applyAnimationDefault(el.getAttribute("animation"));
    },
  };

  // animation="off" starts the pedestal locator's tumble switched off (default: on). The kit polls the
  // WSL_PedAnimDefault marker and turns the animation off once when it goes inactive; the ANIMATION button on the
  // pedestal still turns it back on. The kit loads after mount returns, so keep looking for the marker for a while.
  const ANIM_MARKER = "WSL_PedAnimDefault";
  async function applyAnimationDefault(raw) {
    const value = (raw || "").trim().toLowerCase();
    if (!["off", "false", "0", "no"].includes(value) || !BS.Scene) return;
    const scene = BS.Scene.GetInstance();
    for (let i = 0; i < 120; i++) {
      try {
        const marker = await scene.Find(ANIM_MARKER);
        if (marker) { marker.SetActive(false); return; }
      } catch (_) {}
      await new Promise((r) => setTimeout(r, 1000));
    }
    console.warn("[world-space-locator] animation=off: pedestal not found");
  }

  // [L] toggles the Locator Console (flat screen). The kit's graphs watch the WSL_ConsoleKeyToggle object:
  // flipping it on or off toggles the console, so the page only has to flip it. Local to this player.
  const CONSOLE_KEY = "WSL_ConsoleKeyToggle";
  let keyListening = false;
  function listenForConsoleKey() {
    if (keyListening || !BS.Scene || !BS.KeyCode) return;
    keyListening = true;
    const scene = BS.Scene.GetInstance();
    let marker = null;
    let markerOn = true;
    scene.On("key-press", async (e) => {
      if (!e.detail || e.detail.key !== BS.KeyCode.L) return;
      try {
        if (!marker) marker = await scene.Find(CONSOLE_KEY);
        if (!marker) return; // kit not loaded yet
        markerOn = !markerOn;
        marker.SetActive(markerOn);
      } catch (err) {
        console.warn("[world-space-locator] console key:", err);
      }
    });
  }

  function collectSnippetNames() {
    const names = new Set(DEFAULT_NAMES);
    const normalizedSelf = new URL(scriptSrc, document.baseURI).href;
    document.querySelectorAll("bs-snippet[script]").forEach((el) => {
      try {
        const elScript = new URL(el.getAttribute("script"), document.baseURI).href;
        const elName = (el.getAttribute("name") || "").trim();
        if (elName && elScript === normalizedSelf) {
          names.add(elName);
        }
      } catch (_) {}
    });
    return names;
  }

  function register() {
    if (!window.BS || !BS.snippets || typeof BS.snippets.register !== "function") {
      console.error("[world-space-locator] BS.snippets.register is not available.");
      return;
    }

    for (const name of collectSnippetNames()) {
      if (!BS.snippets.isRegistered || !BS.snippets.isRegistered(name)) {
        BS.snippets.register(name, handler);
      }
    }
  }

  if (window.BS && BS.snippets) {
    register();
  } else {
    window.addEventListener("bs-loaded", register, { once: true });
  }
})();
