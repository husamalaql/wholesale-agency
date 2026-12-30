export function requireUserSession(request, response, next) {
  if (!request.session?.userId) {
    return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
  }
  next();
}

export function requireAuthentication(request, response, next) {
  const session = request.session;
  if (!session?.userId) {
    return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
  }
  if (session.devicePending || session.deviceReplacementPending) {
    return response.status(403).json({ error: 'DEVICE_APPROVAL_REQUIRED' });
  }
  next();
}
