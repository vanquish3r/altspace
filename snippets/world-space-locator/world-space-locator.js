(() => {
  const SNIPPET_NAME = "world-space-locator";
  const DEFAULT_POSITION = [0, 0, 3];
  const DEFAULT_ROTATION = [0, 0, 0];
  const FALLBACK_SCRIPT_URL =
    "https://vanquish3r.github.io/vanquish3r-altspace/snippets/world-space-locator/world-space-locator.js";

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

  function register() {
    if (!window.BS || !BS.snippets || typeof BS.snippets.register !== "function") {
      console.error(`[${SNIPPET_NAME}] BS.snippets.register is not available.`);
      return;
    }

    BS.snippets.register(SNIPPET_NAME, {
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
      },
    });
  }

  if (window.BS && BS.snippets) {
    register();
  } else {
    window.addEventListener("bs-loaded", register, { once: true });
  }
})();
