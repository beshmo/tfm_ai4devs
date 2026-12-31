import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useEffect, useState } from "react";
import { ToastHost, useToast } from ".";

let toast: ReturnType<typeof useToast>;

function Probe() {
  const current = useToast();
  useEffect(() => {
    toast = current;
  });
  const [removable, setRemovable] = useState(true);
  return (
    <>
      <input aria-label="field" />
      {removable && <input aria-label="removable field" />}
      <button type="button" onClick={() => setRemovable(false)}>
        remove the field
      </button>
    </>
  );
}

const contentRef = createRef<HTMLElement>();
const host = () => (
  <ToastHost contentRef={contentRef}>
    <main ref={contentRef} tabIndex={-1}>
      <Probe />
    </main>
  </ToastHost>
);
const renderHost = () => render(host());

const success = (text: string) => act(() => toast.showSuccess(text));
const failure = (text: string) => act(() => toast.showError(text));
const elapse = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const status = () => screen.getByRole("status");
const alert = () => screen.getByRole("alert");
const zone = () => status().parentElement!;
const content = () => screen.getByRole("main");
const closeButton = () => screen.queryByRole("button", { name: "Cerrar" });

describe("ToastHost", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("has both regions, empty, before any message", () => {
    renderHost();

    expect(status()).toBeEmptyDOMElement();
    expect(alert()).toBeEmptyDOMElement();
    expect(closeButton()).not.toBeInTheDocument();
  });

  it.each([
    ["success", success, status, alert],
    ["error", failure, alert, status],
  ])(
    "announces a %s in its region without moving the focus",
    (_kind, show, region, other) => {
      renderHost();
      screen.getByLabelText("field").focus();

      show("Done");

      expect(region()).toHaveTextContent("Done");
      expect(other()).toBeEmptyDOMElement();
      expect(screen.getByLabelText("field")).toHaveFocus();
    },
  );

  describe("duration", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it("removes a success after 5 seconds", () => {
      renderHost();
      success("Saved");

      elapse(4999);
      expect(status()).toHaveTextContent("Saved");
      elapse(1);
      expect(status()).toBeEmptyDOMElement();
      expect(closeButton()).not.toBeInTheDocument();
    });

    it("keeps an error after a minute", () => {
      renderHost();
      failure("Broken");

      elapse(60_000);

      expect(alert()).toHaveTextContent("Broken");
    });

    it("gives a second success its full 5 seconds", () => {
      renderHost();
      success("First");
      elapse(4000);
      success("Second");

      elapse(4999);
      expect(status()).toHaveTextContent("Second");
      elapse(1);
      expect(status()).toBeEmptyDOMElement();
    });

    it("restarts the duration when the same text is repeated", () => {
      renderHost();
      success("Saved");
      elapse(4000);
      success("Saved");

      elapse(4999);
      expect(status()).toHaveTextContent("Saved");
      elapse(1);
      expect(status()).toBeEmptyDOMElement();
    });

    it("does not let the timer of a success remove the error that replaced it", () => {
      renderHost();
      success("Saved");
      elapse(4000);
      failure("Broken");

      elapse(5000);

      expect(alert()).toHaveTextContent("Broken");
    });

    it("leaves no timer behind when unmounted", () => {
      const { unmount } = renderHost();
      success("Saved");
      expect(vi.getTimerCount()).toBe(1);

      unmount();

      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe("replacement", () => {
    it("shows only the latest message, also of another kind", () => {
      renderHost();

      failure("Broken");
      success("Saved");
      expect(status()).toHaveTextContent("Saved");
      expect(alert()).toBeEmptyDOMElement();

      success("Saved again");
      expect(status().textContent).toBe("Saved again");

      failure("Broken again");
      expect(alert().textContent).toBe("Broken again");
      expect(status()).toBeEmptyDOMElement();
    });

    it.each([
      ["success", success],
      ["error", failure],
    ])("inserts a repeated %s text as a new node", (_kind, show) => {
      renderHost();
      show("Done");
      const first = screen.getByText("Done");

      show("Done");

      expect(first).not.toBeInTheDocument();
      expect(screen.getByText("Done")).toBeInTheDocument();
    });
  });

  describe("dismissal", () => {
    async function close(
      user: ReturnType<typeof userEvent.setup>,
      device: string,
    ) {
      if (device === "mouse") {
        await user.click(closeButton()!);
      } else {
        closeButton()!.focus();
        await user.keyboard("{Enter}");
      }
    }

    it.each(["mouse", "keyboard"])(
      "closes with the %s and returns the focus to where it was",
      async (device) => {
        const user = userEvent.setup();
        renderHost();
        failure("Broken");
        const button = closeButton()!;
        expect(status()).not.toContainElement(button);
        expect(alert()).not.toContainElement(button);
        screen.getByLabelText("field").focus();

        await close(user, device);

        expect(alert()).toBeEmptyDOMElement();
        expect(closeButton()).not.toBeInTheDocument();
        expect(screen.getByLabelText("field")).toHaveFocus();
      },
    );

    it.each(["mouse", "keyboard"])(
      "closes with the %s and focuses the content without a previous control",
      async (device) => {
        const user = userEvent.setup();
        renderHost();
        failure("Broken");

        await close(user, device);

        expect(content()).toHaveFocus();
      },
    );

    it("focuses the content when the previous control is gone", async () => {
      const user = userEvent.setup();
      renderHost();
      failure("Broken");
      screen.getByLabelText("removable field").focus();
      closeButton()!.focus();
      // A click without focus: the focus stays on the close button.
      fireEvent.click(screen.getByRole("button", { name: "remove the field" }));

      await user.keyboard("{Enter}");

      expect(content()).toHaveFocus();
    });

    it("keeps the previous control when focused again from nowhere", async () => {
      const user = userEvent.setup();
      renderHost();
      failure("Broken");
      screen.getByLabelText("field").focus();
      closeButton()!.focus();
      closeButton()!.blur();
      closeButton()!.focus();

      await user.keyboard("{Enter}");

      expect(screen.getByLabelText("field")).toHaveFocus();
    });

    it("forgets the previous control of a closed message", async () => {
      const user = userEvent.setup();
      renderHost();
      failure("Broken");
      screen.getByLabelText("field").focus();
      await close(user, "keyboard");

      failure("Broken again");
      (document.activeElement as HTMLElement).blur();
      await close(user, "keyboard");

      expect(content()).toHaveFocus();
    });

    it("returns the focus when a success expires with it on the button", () => {
      vi.useFakeTimers();
      renderHost();
      success("Saved");
      screen.getByLabelText("field").focus();
      closeButton()!.focus();

      elapse(5000);

      expect(screen.getByLabelText("field")).toHaveFocus();
    });

    it("focuses the content when a success expires without a previous control", () => {
      vi.useFakeTimers();
      renderHost();
      success("Saved");
      closeButton()!.focus();

      elapse(5000);

      expect(content()).toHaveFocus();
    });

    it("never focuses the message zone", () => {
      renderHost();
      failure("Broken");

      zone().focus();

      expect(zone()).not.toHaveFocus();
    });

    it("does not take the focus when the close button did not have it", () => {
      renderHost();
      failure("Broken");
      screen.getByLabelText("field").focus();

      fireEvent.click(closeButton()!);

      expect(screen.getByLabelText("field")).toHaveFocus();
    });
  });

  it("ignores the functions of an unmounted host in the next one", () => {
    const first = renderHost();
    const stale = toast;
    first.unmount();
    renderHost();

    act(() => {
      stale.showSuccess("Late");
      stale.showError("Later");
    });

    expect(status()).toBeEmptyDOMElement();
    expect(alert()).toBeEmptyDOMElement();
  });

  it("keeps the same functions while messages change", () => {
    const { rerender } = renderHost();
    const initial = toast;

    success("Saved");
    rerender(host());

    expect(toast).toBe(initial);
  });

  it("fails without a host", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(() => render(<Probe />)).toThrow("ToastHost");

    vi.restoreAllMocks();
  });
});
