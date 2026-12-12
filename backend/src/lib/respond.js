
export function respondOk(req, res, data, status = 200) {
  res.status(status).json({ data, error: null, requestId: req.requestId })
}

export function respondError(req, res, status, message, details) {
  const error = details !== undefined ? { message, details } : { message }
  res.status(status).json({ data: null, error, requestId: req.requestId })
}
