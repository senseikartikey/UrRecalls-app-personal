import { ExpoConfig, ConfigContext } from "expo/config";

//  https://docs.expo.dev/workflow/configuration/
export default ({ config }: ConfigContext): ExpoConfig => {
  // Environment variables or any logic to dynamically set the config
  const clerkPublishableKey = process.env.CLERK_PUBLISHABLE_KEY;

  return {
    name: "UrRecalls",
    slug: "urrecalls",
    version: "1.0.0",
    assetBundlePatterns: ["*/"],
    userInterfaceStyle: "automatic",
    ios: {
      bundleIdentifier: "com.wantley.UrRecalls",
    },
    android: {
      package: "com.wantley.UrRecalls",
      jsEngine: "hermes",
    },
    extra: {
      clerkPublishableKey,
      eas: {
        projectId: "d0d35c10-1f24-4cbd-89f6-ca86b4128323",
      },
    },
    plugins: [
      "expo-secure-store",
      "expo-localization",
    ],
  };
};