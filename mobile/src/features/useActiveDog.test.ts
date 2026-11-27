import { pickActiveDog } from "./useActiveDog";
import { biscuit, pretzel } from "../../test/fixtures";

describe("pickActiveDog", () => {
  test("a valid id picks that dog", () => {
    expect(pickActiveDog([biscuit, pretzel], pretzel.id)).toBe(pretzel);
  });
  test("a stale id falls back to the first dog", () => {
    expect(pickActiveDog([biscuit, pretzel], "gone")).toBe(biscuit);
    expect(pickActiveDog([biscuit, pretzel], null)).toBe(biscuit);
  });
  test("no dogs gives undefined", () => {
    expect(pickActiveDog([], "gone")).toBeUndefined();
  });
});
