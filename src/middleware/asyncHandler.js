/**
 * Wraps async Express 4 route handlers so rejected promises forward to Express's
 * error middleware instead of crashing the process as unhandled rejections.
 */
export function asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
