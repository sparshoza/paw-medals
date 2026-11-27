import { Text, View } from "react-native";

export default function Index() {
  return (
    <View style={{ flex: 1, justifyContent: "center", padding: 24 }}>
      <Text accessibilityRole="header" style={{ fontSize: 28, fontWeight: "700" }}>
        Paw Medals
      </Text>
    </View>
  );
}
