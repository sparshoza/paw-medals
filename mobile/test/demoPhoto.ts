import { fireEvent, screen, waitFor } from "@testing-library/react-native";

/** Press "Use a demo photo" once the dog's division has loaded and the button is enabled. */
export async function pressDemoPhoto() {
  const button = await screen.findByRole("button", { name: "Use a demo photo" });
  await waitFor(() => expect(button).toBeEnabled());
  await fireEvent.press(button);
}
