import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter } from "react-router";
import { AppShell } from "./AppShell";

// The frame is tested without what the tabs ask to the API.
vi.mock("../../features/objectives/ObjectivesPage", () => ({
  ObjectivesPage: () => <h2>Objetivos</h2>,
}));

const TABS = [
  ["Diario", "/diary"],
  ["Tareas", "/tasks"],
  ["Objetivos", "/objectives"],
  ["Informe", "/report"],
] as const;

function renderShell(path: string) {
  window.history.replaceState(null, "", path);
  const onLogout = vi.fn();
  render(
    <BrowserRouter>
      <AppShell onLogout={onLogout} />
    </BrowserRouter>,
  );
  return { onLogout, user: userEvent.setup() };
}

const tab = (name: string) =>
  within(screen.getByRole("navigation")).getByRole("link", { name });

function expectCurrent(name: string, path: string) {
  const current = within(screen.getByRole("navigation"))
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page");
  expect(current).toEqual([tab(name)]);
  expect(
    within(screen.getByRole("main")).getByRole("heading", { level: 2 }),
  ).toHaveTextContent(name);
  expect(window.location.pathname).toBe(path);
}

describe("AppShell", () => {
  it("lists exactly the four tabs, in order, with one marked as current", () => {
    renderShell("/diary");

    const links = within(screen.getByRole("navigation")).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(
      TABS.map(([name]) => name),
    );
    expectCurrent("Diario", "/diary");
  });

  it.each(TABS)("opens %s from its own address", (name, path) => {
    renderShell(path);

    expectCurrent(name, path);
  });

  it.each(["/", "/unknown", "/tasks/unknown"])(
    "leads from %s to the diary",
    (path) => {
      renderShell(path);

      expectCurrent("Diario", "/diary");
    },
  );

  it("changes tab with the mouse and with the keyboard, and goes back", async () => {
    const { user } = renderShell("/diary");

    await user.click(tab("Informe"));
    await vi.waitFor(() => expectCurrent("Informe", "/report"));

    tab("Tareas").focus();
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expectCurrent("Tareas", "/tasks"));

    window.history.back();
    await vi.waitFor(() => expectCurrent("Informe", "/report"));
    window.history.back();
    await vi.waitFor(() => expectCurrent("Diario", "/diary"));
  });

  it.each(TABS)("offers to log out in %s", async (_name, path) => {
    const { user, onLogout } = renderShell(path);
    const button = screen.getByRole("button", { name: "Cerrar sesión" });
    expect(button).toBeVisible();

    button.focus();
    await user.keyboard("{Enter}");

    expect(onLogout).toHaveBeenCalledTimes(1);
  });
});
