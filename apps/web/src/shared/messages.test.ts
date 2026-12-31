import { messages, saveFailedMessage } from "./messages";

describe("saveFailedMessage", () => {
  it("starts with the common prefix without a reason", () => {
    expect(saveFailedMessage()).toBe("No se pudo guardar.");
  });

  it("adds the reason after the common prefix", () => {
    expect(saveFailedMessage(messages.invalidClientDate)).toBe(
      "No se pudo guardar: la fecha de tu dispositivo no es correcta.",
    );
  });
});
