// Metro config for a pnpm monorepo. Expo's default config already watches the
// workspace root; the extra bit here makes sure there is only ONE copy of React
// (and of the libraries that keep React context) in the bundle. Without it,
// packages/data would load its own React from packages/data/node_modules and
// every hook would crash with "Invalid hook call".
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const config = getDefaultConfig(__dirname);

const singletons = ["react", "react-native", "@tanstack/react-query", "@supabase/supabase-js"];
const appModules = path.resolve(__dirname, "node_modules");

const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const root = singletons.find((s) => moduleName === s || moduleName.startsWith(s + "/"));
  if (root) {
    // Resolve as if the import came from this app, so every package shares it.
    const fromApp = { ...context, originModulePath: path.join(appModules, "__ourly__.js") };
    return (defaultResolve ?? context.resolveRequest)(fromApp, moduleName, platform);
  }
  return (defaultResolve ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
