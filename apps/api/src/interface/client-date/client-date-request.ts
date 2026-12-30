import type { CalendarDate } from "@diario/shared/kernel";
import type { Request } from "express";

/** Request that went through `ClientDateInterceptor`. */
export type ClientDateRequest = Request & { clientDate?: CalendarDate };
