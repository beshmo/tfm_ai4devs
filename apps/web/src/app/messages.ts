/** Interface texts. The `message` of the API is never shown. */
export const messages = {
  appTitle: "Diario de trabajo",
  usernameLabel: "Usuario",
  passwordLabel: "Contraseña",
  submit: "Entrar",
  submitting: "Entrando…",
  logout: "Cerrar sesión",
  logoutFailed: "No se ha podido cerrar la sesión. Inténtalo de nuevo.",
  sessionExpired: "Tu sesión ha caducado. Inicia sesión de nuevo.",
  loading: "Cargando…",
  unavailable: "No se ha podido conectar con el servidor.",
  retry: "Reintentar",
  emptyUsername: "Escribe tu usuario.",
  emptyPassword: "Escribe tu contraseña.",
  invalidUsername: "El usuario no es válido.",
  invalidPassword: "La contraseña no es válida.",
  invalidCredentials: "Usuario o contraseña incorrectos.",
  lockedMinutes: (minutes: number) =>
    `Demasiados intentos fallidos. Vuelve a intentarlo dentro de ${minutes} ${
      minutes === 1 ? "minuto" : "minutos"
    }.`,
  lockedSeconds:
    "Demasiados intentos. Espera unos segundos y vuelve a intentarlo.",
  lockedUnknown:
    "Demasiados intentos fallidos. Espera unos minutos y vuelve a intentarlo.",
  loginFailed: "No se ha podido iniciar sesión. Inténtalo de nuevo.",
} as const;
