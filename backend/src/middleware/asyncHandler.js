// Express 4 does not forward rejected promises from async route
// handlers to the error handler. Wrap every 2-argument handler
// (req, res) so database errors become a clean 500 JSON response
// instead of a hung request. 3-argument middleware (req, res, next)
// such as requireLogin is left untouched.
function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function wrapRouter(router) {
  for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    const original = router[method].bind(router);
    router[method] = (path, ...handlers) => original(
      path,
      ...handlers.map((handler) => (handler.length >= 3 ? handler : asyncHandler(handler))),
    );
  }
  return router;
}

module.exports = { asyncHandler, wrapRouter };
