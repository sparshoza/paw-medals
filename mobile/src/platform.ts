import { Platform } from "react-native";

/** The one platform switch; tests mock this module. */
export function isWeb(): boolean {
  return Platform.OS === "web";
}
