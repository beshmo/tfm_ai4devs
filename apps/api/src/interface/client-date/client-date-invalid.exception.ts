import { BadRequestException } from "@nestjs/common";

/** 400 `CLIENT_DATE_INVALID`. The message never repeats the received value. */
export class ClientDateInvalidException extends BadRequestException {
  constructor() {
    super("X-Client-Date is missing or out of range");
  }
}
