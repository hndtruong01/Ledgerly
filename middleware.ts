// middleware.ts — Edge login middleware injecting active gate header for protected secrets and auth routes
import { NextResponse, type NextRequest } from 'next/server'

export function middleware(req: NextRequest): NextResponse {
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-login-middleware', 'active')

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })
}

export const config = {
  matcher: ['/api/secrets/:path*', '/api/secrets', '/api/auth/:path*'],
}
