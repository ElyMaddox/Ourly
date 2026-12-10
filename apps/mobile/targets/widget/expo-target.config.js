// Home-screen widget ("Due today"). @bacons/apple-targets turns this folder into
// an Xcode WidgetKit target on `npx expo prebuild`. The app writes the data into
// the shared App Group (src/lib/widget.ts); the Swift code only reads it.
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: "widget",
  name: "OurlyWidget",
  displayName: "Ourly",
  deploymentTarget: "17.0",
  bundleIdentifier: ".widget",
  colors: {
    $accent: { color: "#1f6e68", darkColor: "#4fb3a9" },
    $widgetBackground: { color: "#fffcf8", darkColor: "#1c1714" },
  },
  entitlements: {
    "com.apple.security.application-groups": config.ios.entitlements["com.apple.security.application-groups"],
  },
});
