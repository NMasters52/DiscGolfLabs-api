import { STATUS_CODES } from "node:http";

const CLIENT_ERROR_MESSAGES = Object.freeze({
  "encoding.unsupported": "Unsupported content encoding",
  "charset.unsupported": "Unsupported charset",
  "request.aborted": "Request aborted",
  "request.size.invalid": "Invalid request size",
});

/**
 * Final JSON error handler for Express routes.
 */
export function errorHandler(err, _req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (
    err?.type === "entity.parse.failed" ||
    (err instanceof SyntaxError &&
      (err.status === 400 || err.statusCode === 400) &&
      "body" in err)
  ) {
    return res.status(400).json({ error: "Invalid JSON payload" });
  }

  if (
    err?.type === "entity.too.large" ||
    err?.status === 413 ||
    err?.statusCode === 413
  ) {
    return res.status(413).json({ error: "Request payload too large" });
  }

  const status = err?.status ?? err?.statusCode;
  if (
    err?.expose === true &&
    Number.isInteger(status) &&
    status >= 400 &&
    status <= 499
  ) {
    const safeMessage =
      (typeof err?.type === "string" &&
        Object.hasOwn(CLIENT_ERROR_MESSAGES, err.type) &&
        CLIENT_ERROR_MESSAGES[err.type]) ||
      STATUS_CODES[status] ||
      "Bad request";
    return res.status(status).json({ error: safeMessage });
  }

  console.error("Unhandled route error:", err?.message || err);
  return res.status(500).json({ error: "Internal server error" });
}
