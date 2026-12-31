import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { ToastHost, useToast } from ".";

let toast: ReturnType<typeof useToast>;

function Probe() {
  const current = useToast();
  useEffect(() => {
    toast = current;
  });
  return <input aria-label="field" />;
}

const host = () => (
  <ToastHost>
    <Probe />
  </ToastHost>
);
const renderHost = () => render(host());

const success = (text: string) => act(() => toast.showSuccess(text));
const failure = (text: string) => act(() => toast.showError(text));
const elapse = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const status = () => screen.getByRole("status");
const alert = () => screen.getByRole("alert");
const zone = () => status().parentElement;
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
    it.each(["mouse", "keyboard"])(
      "closes with the %s and keeps the focus in the message zone",
      async (device) => {
        const user = userEvent.setup();
        renderHost();
        failure("Broken");
        const button = closeButton()!;
        expect(status()).not.toContainElement(button);
        expect(alert()).not.toContainElement(button);

        if (device === "mouse") {
          await user.click(button);
        } else {
          button.focus();
          await user.keyboard("{Enter}");
        }

        expect(alert()).toBeEmptyDOMElement();
        expect(closeButton()).not.toBeInTheDocument();
        expect(zone()).toHaveFocus();
        await user.tab();
        expect(screen.getByLabelText("field")).toHaveFocus();
      },
    );

    it("keeps the focus in the zone when a success expires with it on the button", () => {
      vi.useFakeTimers();
      renderHost();
      success("Saved");
      closeButton()!.focus();

      elapse(5000);

      expect(zone()).toHaveFocus();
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
