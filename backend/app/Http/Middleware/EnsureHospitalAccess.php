<?php

namespace App\Http\Middleware;

use App\Services\LicenseService;
use App\Support\Tenant;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Hospital-side routes: user must belong to an active hospital. Sets the tenant for scoping. */
class EnsureHospitalAccess
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $hospital = $user?->hospital;

        abort_if(! $hospital, 403, 'This account is not linked to a hospital.');
        abort_if(! $user->is_active, 403, 'Your account is disabled.');
        if (LicenseService::offline()) {
            $license = app(LicenseService::class);
            $license->sync($hospital);
            $state = $license->status();
            abort_unless(in_array($state['status'], ['valid', 'grace'], true), 403, $state['message']);
        }
        abort_if(! $hospital->isActive(), 403, 'Hospital account is suspended or subscription expired. Contact the platform admin.');

        Tenant::set($hospital);

        return $next($request);
    }
}
