import { render, screen } from "@testing-library/react";
import { StrictMode, useRef, type RefObject } from "react";
import { useFocusFallback } from "./use-focus-fallback";

function Removable({
  fallbackRef,
}: {
  fallbackRef: RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusFallback(ref, fallbackRef);
  return (
    <div ref={ref}>
      <button type="button">inside</button>
    </div>
  );
}

function Fixture({ shown }: { shown: boolean }) {
  const fallbackRef = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <h2 ref={fallbackRef} tabIndex={-1}>
        fallback
      </h2>
      <input aria-label="elsewhere" />
      {shown && <Removable fallbackRef={fallbackRef} />}
    </>
  );
}

describe.each([
  ["plain rendering", false],
  ["StrictMode", true],
])("useFocusFallback in %s", (_mode, strict) => {
  function renderFixture() {
    const tree = (shown: boolean) =>
      strict ? (
        <StrictMode>
          <Fixture shown={shown} />
        </StrictMode>
      ) : (
        <Fixture shown={shown} />
      );
    const { rerender } = render(tree(true));
    return { remove: () => rerender(tree(false)) };
  }

  it("moves the focus to the fallback when its element goes away with it", () => {
    const { remove } = renderFixture();
    screen.getByRole("button", { name: "inside" }).focus();

    remove();

    expect(screen.getByRole("heading")).toHaveFocus();
  });

  it("leaves a focus that is somewhere else", () => {
    const { remove } = renderFixture();
    screen.getByLabelText("elsewhere").focus();

    remove();

    expect(screen.getByLabelText("elsewhere")).toHaveFocus();
  });
});
