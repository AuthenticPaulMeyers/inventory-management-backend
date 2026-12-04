export function authenticate(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: { message: 'Authentication required.' } });
  }

  return next();
}