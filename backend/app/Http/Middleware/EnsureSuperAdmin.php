<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureSuperAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_if(\App\Services\LicenseService::offline(), 404, 'The platform panel is not available on an offline installation.');
        abort_unless($request->user()?->isSuperAdmin(), 403, 'Only the platform admin can do this.');

        return $next($request);
    }
}
