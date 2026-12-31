/** Interface texts shared by the tabs. The `message` of the API is never shown. */
export const messages = {
  loading: "Cargando…",
  loadFailed: "No se han podido cargar los datos.",
  retry: "Reintentar",
  close: "Cerrar",
  /** Reason of `CLIENT_DATE_INVALID`, the same for every write. */
  invalidClientDate: "la fecha de tu dispositivo no es correcta.",
} as const;

/** Error text of a failed save. `reason` continues the sentence, with its period. */
export function saveFailedMessage(reason?: string): string {
  return reason ? `No se pudo guardar: ${reason}` : "No se pudo guardar.";
}
