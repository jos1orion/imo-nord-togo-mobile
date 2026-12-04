import { NextResponse } from 'next/server';

export const ALLOWED_WEB_ORIGIN = 'https://imo-prestige.netlify.app';
const ALLOWED_HEADERS = 'Authorization, Content-Type';

export function isAllowedCorsOrigin(origin: string | null): boolean {
  return origin === ALLOWED_WEB_ORIGIN;
}

export function isForbiddenCorsOrigin(origin: string | null): boolean {
  return Boolean(origin && !isAllowedCorsOrigin(origin));
}

export function applyCorsHeaders(
  request: Request,
  response: NextResponse,
  allowedMethods: string,
): NextResponse {
  const origin = request.headers.get('origin');
  response.headers.set('Vary', 'Origin');
  if (isAllowedCorsOrigin(origin)) {
    response.headers.set('Access-Control-Allow-Origin', ALLOWED_WEB_ORIGIN);
    response.headers.set('Access-Control-Allow-Methods', allowedMethods);
    response.headers.set('Access-Control-Allow-Headers', ALLOWED_HEADERS);
    response.headers.set('Access-Control-Max-Age', '86400');
  }
  return response;
}

export function createCorsPreflightResponse(
  request: Request,
  allowedMethods: string,
): NextResponse {
  const origin = request.headers.get('origin');
  if (isForbiddenCorsOrigin(origin)) {
    return NextResponse.json({ error: 'Origine non autorisée.' }, { status: 403 });
  }
  const response = new NextResponse(null, { status: 204 });
  return applyCorsHeaders(request, response, allowedMethods);
}

export function rejectForbiddenOrigin(request: Request): NextResponse | null {
  const origin = request.headers.get('origin');
  if (!isForbiddenCorsOrigin(origin)) return null;
  const response = NextResponse.json({ error: 'Origine non autorisée.' }, { status: 403 });
  response.headers.set('Vary', 'Origin');
  return response;
}
