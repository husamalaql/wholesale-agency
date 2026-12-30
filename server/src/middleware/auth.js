export function requireAuthentication(request, response, next) {
  if (!request.session?.userId) {
    return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
  }

  if (request.session.devicePending || request.session.deviceReplacementPending) {
    return response.status(403).json({ error: 'DEVICE_APPROVAL_REQUIRED' });
  }

  next();
}
