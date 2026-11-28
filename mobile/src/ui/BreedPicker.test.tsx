import { fireEvent, render, screen } from "@testing-library/react-native";
import { BreedPicker, filterBreeds } from "./BreedPicker";

describe("filterBreeds", () => {
  test("an empty query lists Mixed breed first", () => {
    const all = filterBreeds("");
    expect(all[0]).toBe("Mixed breed");
    expect(all.length).toBeGreaterThan(200);
    expect(all.filter((b) => b === "Mixed breed")).toHaveLength(1);
  });

  test("matches a substring without regard to case", () => {
    expect(filterBreeds("dach")).toContain("Dachshund");
    expect(filterBreeds("DACH")).toContain("Dachshund");
  });

  test("Mixed breed leads when it matches and is absent when it does not", () => {
    expect(filterBreeds("mix")[0]).toBe("Mixed breed");
    expect(filterBreeds("dach")).not.toContain("Mixed breed");
  });

  test("keeps list order and returns nothing for a miss", () => {
    const hits = filterBreeds("terrier");
    expect(hits).toEqual([...hits].sort((a, b) => a.localeCompare(b)));
    expect(filterBreeds("zzz")).toEqual([]);
  });
});

describe("BreedPicker", () => {
  test("search then choose reports the breed", async () => {
    const onChange = jest.fn();
    await render(<BreedPicker value={null} onChange={onChange} />);
    expect(screen.getByText("Choose a breed")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Breed" }));
    await fireEvent.changeText(await screen.findByLabelText("Search breeds"), "dach");
    await fireEvent.press(screen.getByRole("button", { name: "Dachshund" }));
    expect(onChange).toHaveBeenCalledWith("Dachshund");
  });

  test("a search with no match says so", async () => {
    await render(<BreedPicker value={null} onChange={jest.fn()} />);
    await fireEvent.press(screen.getByRole("button", { name: "Breed" }));
    await fireEvent.changeText(await screen.findByLabelText("Search breeds"), "zzz");
    expect(screen.getByText(/No breed matches/)).toBeTruthy();
  });

  test("shows the error under the field", async () => {
    await render(<BreedPicker value={null} onChange={jest.fn()} error="Pick a breed." />);
    expect(screen.getByText("Pick a breed.")).toBeTruthy();
  });
});
