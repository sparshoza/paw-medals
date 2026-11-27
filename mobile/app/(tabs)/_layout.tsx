import { Tabs } from "expo-router";
import { TabBar } from "../../src/ui/TabBar";

// Tabs are peers, so switching never slides.
export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, animation: "none" }}
    >
      <Tabs.Screen name="home" options={{ title: "Home" }} />
      <Tabs.Screen name="race" options={{ title: "Race" }} />
      <Tabs.Screen name="dog" options={{ title: "Dog" }} />
    </Tabs>
  );
}
