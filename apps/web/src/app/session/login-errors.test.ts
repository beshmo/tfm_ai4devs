import { ApiError, NetworkError } from "../../api";
import { loginErrorMessage, validateLogin } from "./login-errors";

const API_MESSAGE = "Message of the API";

function apiError(status: number, retryAfterSeconds?: number) {
  return new ApiError(
    status,
    "SOME_CODE",
    API_MESSAGE,
    undefined,
    retryAfterSeconds,
  );
}

const lockout = (minutes: string) =>
  `Demasiados intentos fallidos. Vuelve a intentarlo dentro de ${minutes}.`;
const SHORT_WAIT =
  "Demasiados intentos. Espera unos segundos y vuelve a intentarlo.";
const UNKNOWN_WAIT =
  "Demasiados intentos fallidos. Espera unos minutos y vuelve a intentarlo.";
const OTHER = "No se ha podido iniciar sesión. Inténtalo de nuevo.";

describe("login error message", () => {
  it.each([
    ["401", apiError(401), "Usuario o contraseña incorrectos."],
    ["429 with 900 s", apiError(429, 900), lockout("15 minutos")],
    ["429 with 601 s", apiError(429, 601), lockout("11 minutos")],
    ["429 with 61 s", apiError(429, 61), lockout("2 minutos")],
    ["429 with 60 s", apiError(429, 60), lockout("1 minuto")],
    ["429 with 59 s", apiError(429, 59), SHORT_WAIT],
    ["429 with 1 s", apiError(429, 1), SHORT_WAIT],
    ["429 with 0 s", apiError(429, 0), SHORT_WAIT],
    ["429 without a waiting time", apiError(429), UNKNOWN_WAIT],
    ["400", apiError(400), OTHER],
    ["500", apiError(500), OTHER],
    ["a network failure", new NetworkError(), OTHER],
    ["an invalid response", new Error(API_MESSAGE), OTHER],
  ])("is the expected one for %s", (_case, error, expected) => {
    expect(loginErrorMessage(error)).toBe(expected);
  });
});

describe("login validation", () => {
  const valid = { username: "demo", password: "invented-secret" };

  it("accepts values the API accepts", () => {
    expect(validateLogin(valid)).toEqual({});
    expect(
      validateLogin({ username: "u".repeat(60), password: "p".repeat(256) }),
    ).toEqual({});
  });

  it("asks for each empty field", () => {
    expect(validateLogin({ username: "", password: "" })).toEqual({
      username: "Escribe tu usuario.",
      password: "Escribe tu contraseña.",
    });
  });

  it.each([
    ["a 61 character username", { ...valid, username: "u".repeat(61) }],
    ["a control character", { ...valid, username: "de\u0007mo" }],
  ])("rejects %s", (_case, values) => {
    expect(validateLogin(values)).toEqual({
      username: "El usuario no es válido.",
    });
  });

  it("rejects a 257 character password", () => {
    expect(validateLogin({ ...valid, password: "p".repeat(257) })).toEqual({
      password: "La contraseña no es válida.",
    });
  });
});
