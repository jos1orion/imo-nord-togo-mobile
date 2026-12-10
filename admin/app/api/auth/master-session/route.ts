import { NextRequest, NextResponse } from 'next/server';
import {
  MASTER_SESSION_COOKIE_NAME,
  verifyMasterSessionToken,
} from '../../../../lib/masterSession';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const token = request.cookies.get(MASTER_SESSION_COOKIE_NAME)?.value;
  const isMasterAdmin = await verifyMasterSessionToken(token);
  return NextResponse.json({ isMasterAdmin });
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(MASTER_SESSION_COOKIE_NAME, '', {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 0,
  });
  return response;
}
