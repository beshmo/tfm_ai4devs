import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { createApiClient } from "../../api";
import { server } from "../../test/server";
import { ApiClientContext } from "../api-context";
import { LoginPage } from "./LoginPage";

const PASSWORD = "invented-secret";
const EXPIRED = "Tu sesión ha caducado. Inicia sesión de nuevo.";
const REJECTED = "Usuario o contraseña incorrectos.";

const rejected = () =>
  HttpResponse.json(
    { code: "INVALID_CREDENTIALS", message: "Invalid credentials" },
    { status: 401 },
  );
const accepted = () => HttpResponse.json({ username: "demo" });

/** Declares the login endpoint and returns the bodies it receives. */
function loginAnswers(resolver: () => Response | Promise<Response>) {
  const bodies: unknown[] = [];
  server.use(
    http.post("/api/auth/login", async ({ request }) => {
      bodies.push(await request.json());
      return resolver();
    }),
  );
  return bodies;
}

function renderPage({ sessionExpired = false } = {}) {
  const queryClient = new QueryClient();
  const apiClient = createApiClient({ queryClient });
  const onLoggedIn = vi.fn();
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ApiClientContext value={apiClient}>
        <LoginPage sessionExpired={sessionExpired} onLoggedIn={onLoggedIn} />
      </ApiClientContext>
    </QueryClientProvider>,
  );
  return { ...view, queryClient, onLoggedIn, user: userEvent.setup() };
}

const username = () => screen.getByLabelText("Usuario");
const password = () => screen.getByLabelText("Contraseña");
const submit = () => screen.getByRole("button", { name: /Entrar|Entrando…/ });

async function send(
  user: ReturnType<typeof userEvent.setup>,
  name = "demo",
  secret = PASSWORD,
) {
  await user.clear(username());
  if (name) await user.type(username(), name);
  await user.clear(password());
  if (secret) await user.type(password(), secret);
  await user.click(submit());
}

describe("LoginPage", () => {
  it("contains only the username and password form", () => {
    const { container } = renderPage();

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(container.querySelectorAll("form")).toHaveLength(1);
    expect(screen.getAllByRole("button")).toEqual([submit()]);
    expect(container.textContent).not.toMatch(
      /regist|crear cuenta|recuperar|olvid|google|github|microsoft/i,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("has labelled fields ready for password managers, with no length limit", () => {
    renderPage();

    expect(username()).toHaveAttribute("autocomplete", "username");
    expect(username()).toHaveAttribute("autocapitalize", "none");
    expect(password()).toHaveAttribute("type", "password");
    expect(password()).toHaveAttribute("autocomplete", "current-password");
    expect(password()).not.toHaveAttribute("maxlength");
  });

  it("logs in with the keyboard only and starts with an empty cache", async () => {
    const bodies = loginAnswers(accepted);
    const { user, onLoggedIn, queryClient } = renderPage();
    queryClient.setQueryData(["tasks"], ["left over"]);
    expect(username()).toHaveFocus();

    await user.keyboard("demo");
    await user.tab();
    expect(password()).toHaveFocus();
    await user.keyboard(`${PASSWORD}{Enter}`);

    await vi.waitFor(() => expect(onLoggedIn).toHaveBeenCalledTimes(1));
    expect(bodies).toEqual([{ username: "demo", password: PASSWORD }]);
    expect(queryClient.getQueryData(["tasks"])).toBeUndefined();
  });

  it("shows the expired session notice as an alert", () => {
    renderPage({ sessionExpired: true });

    expect(screen.getByRole("alert")).toHaveTextContent(EXPIRED);
  });

  it.each(["demo", "nobody"])(
    "shows the same rejection for %s, keeping the username and clearing the password",
    async (name) => {
      loginAnswers(rejected);
      const { user, onLoggedIn } = renderPage();

      await send(user, name);

      expect((await screen.findByRole("alert")).textContent).toBe(REJECTED);
      expect(username()).toHaveValue(name);
      expect(password()).toHaveValue("");
      expect(password()).toHaveFocus();
      expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
      expect(screen.queryByText("Invalid credentials")).not.toBeInTheDocument();
      expect(onLoggedIn).not.toHaveBeenCalled();
    },
  );

  it("replaces the expiry notice with the rejection", async () => {
    loginAnswers(rejected);
    const { user } = renderPage({ sessionExpired: true });

    await send(user);

    expect(await screen.findByText(REJECTED)).toBeInTheDocument();
    expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
  });

  it("drops the expiry notice while the first submission is pending", async () => {
    let answer!: (response: Response) => void;
    loginAnswers(() => new Promise<Response>((resolve) => (answer = resolve)));
    const { user } = renderPage({ sessionExpired: true });

    await send(user);

    expect(submit()).toHaveAccessibleName("Entrando…");
    expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
    await vi.waitFor(() => expect(answer).toBeDefined());
    answer(rejected());
    await screen.findByText(REJECTED);
  });

  it("drops the expiry notice on a submission with invalid fields", async () => {
    const { user } = renderPage({ sessionExpired: true });

    await send(user, "demo", "");

    expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
  });

  it("drops the previous rejection when a field is then invalid", async () => {
    loginAnswers(rejected);
    const { user } = renderPage();
    await send(user);
    await screen.findByText(REJECTED);

    await user.click(submit());

    expect(password()).toHaveAccessibleDescription("Escribe tu contraseña.");
    expect(screen.queryByText(REJECTED)).not.toBeInTheDocument();
  });

  it("announces a field error when its field already has the focus", async () => {
    const { user } = renderPage();

    await user.keyboard("demo");
    await user.tab();
    await user.keyboard("{Enter}");

    expect(password()).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Escribe tu contraseña.",
    );
  });

  it.each([
    ["both fields empty", "", "", "Usuario", "Escribe tu usuario."],
    ["an empty password", "demo", "", "Contraseña", "Escribe tu contraseña."],
    [
      "a too long username",
      "u".repeat(61),
      PASSWORD,
      "Usuario",
      "El usuario no es válido.",
    ],
  ])(
    "flags %s without sending any request",
    async (_case, name, secret, label, message) => {
      const { user } = renderPage();

      await send(user, name, secret);

      const field = screen.getByLabelText(label);
      expect(field).toHaveFocus();
      expect(field).toHaveAttribute("aria-invalid", "true");
      expect(field).toHaveAccessibleDescription(message);
      // An unexpected request would fail the test (see src/test/setup.ts).
    },
  );

  it("drops the field errors once the values are valid", async () => {
    loginAnswers(rejected);
    const { user } = renderPage();
    await send(user, "", "");

    await send(user);

    await screen.findByText(REJECTED);
    expect(username()).not.toHaveAttribute("aria-invalid");
    expect(username()).not.toHaveAccessibleDescription();
    expect(screen.queryByText("Escribe tu usuario.")).not.toBeInTheDocument();
  });

  it("explains the lockout and lets another user try", async () => {
    const bodies = loginAnswers(() =>
      HttpResponse.json(
        { code: "RATE_LIMITED", message: "Too many attempts" },
        { status: 429, headers: { "Retry-After": "900" } },
      ),
    );
    const { user } = renderPage();

    await send(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Demasiados intentos fallidos. Vuelve a intentarlo dentro de 15 minutos.",
    );

    await send(user, "demo2");

    await vi.waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toMatchObject({ username: "demo2" });
  });

  it.each([
    ["a server error", () => new HttpResponse(null, { status: 500 })],
    ["a network failure", () => HttpResponse.error()],
  ])("keeps what was typed after %s", async (_case, failure) => {
    loginAnswers(failure);
    const { user } = renderPage();

    await send(user);

    expect((await screen.findByRole("alert")).textContent).toBe(
      "No se ha podido iniciar sesión. Inténtalo de nuevo.",
    );
    expect(username()).toHaveValue("demo");
    expect(password()).toHaveValue(PASSWORD);
    expect(submit()).not.toHaveAttribute("aria-disabled", "true");
  });

  it("sends a single request while one is in flight", async () => {
    let answer!: (response: Response) => void;
    const bodies = loginAnswers(
      () => new Promise<Response>((resolve) => (answer = resolve)),
    );
    const { user } = renderPage();

    await send(user);
    await user.click(submit());
    await user.type(password(), "{Enter}");

    expect(submit()).toHaveAccessibleName("Entrando…");
    expect(submit()).toHaveAttribute("aria-disabled", "true");
    expect(submit()).toBeEnabled();
    await vi.waitFor(() => expect(answer).toBeDefined());
    answer(rejected());
    await screen.findByText(REJECTED);
    expect(bodies).toHaveLength(1);
  });
});
