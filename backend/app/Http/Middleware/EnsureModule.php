<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Usage: ->middleware('module:opd') or 'module:opd,reports' (any one is enough). */
class EnsureModule
{
    public function handle(Request $request, Closure $next, string ...$modules): Response
    {
        $allowed = $request->user()->allowedModules();

        abort_if(
            ! array_intersect($modules, $allowed),
            403,
            'This module is not enabled for your hospital or your role.'
        );

        return $next($request);
    }
}
