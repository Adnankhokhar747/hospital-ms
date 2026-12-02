<?php

namespace App\Http\Controllers;

use App\Models\Inquiry;
use App\Models\Plan;
use App\Models\PlatformSetting;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Public marketing website: company details, modules, plans, and the "request a demo" form. */
class PublicSiteController extends Controller
{
    public function site()
    {
        $s = PlatformSetting::values();

        return [
            'company' => collect($s)->only(['company_name', 'phone', 'email', 'address', 'whatsapp', 'site_tagline'])->all(),
            'modules' => collect(config('hms.modules'))->map(fn ($label, $key) => compact('key', 'label'))->values(),
            'show_prices' => ($s['show_prices'] ?? '1') === '1',
            'plans' => ($s['show_prices'] ?? '1') === '1'
                ? Plan::where('is_active', true)->orderBy('billing_months')->orderBy('price')->get()
                    ->map(fn ($p) => [
                        'id' => $p->id, 'name' => $p->name, 'description' => $p->description, 'price' => (float) $p->price,
                        'billing_months' => $p->billing_months, 'modules' => $p->modules ?? [],
                        'limits' => ['doctors' => $p->max_doctors, 'patients' => $p->max_patients, 'employees' => $p->max_employees, 'users' => $p->max_users],
                    ])->values()
                : [],
            'offline' => config('hms.mode') === 'offline',
        ];
    }

    public function inquiry(Request $request)
    {
        abort_if(config('hms.mode') === 'offline', 404);

        // bots: hidden field must stay empty, and a human needs a few seconds to fill the form
        // elapsed_ms = time the form was open in the browser (no clock comparison between PC and server)
        $tooFast = (int) $request->input('elapsed_ms', 0) < 3000;
        if (filled($request->input('website')) || $tooFast) {
            return response()->json(['message' => 'Thank you. We will contact you soon.']); // look successful, store nothing
        }

        // max 5 requests per day from one IP (route throttle covers bursts)
        $key = 'inquiry:'.$request->ip();
        if (RateLimiter::tooManyAttempts($key, 5)) {
            throw ValidationException::withMessages(['phone' => 'Too many requests from this network today. Please call or WhatsApp us.']);
        }

        $clean = fn ($v) => is_string($v) ? trim(strip_tags($v)) : $v;
        $request->merge(collect($request->only(['name', 'hospital_name', 'city', 'phone', 'email', 'message']))->map($clean)->all());
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'hospital_name' => ['required', 'string', 'min:2', 'max:150'],
            'city' => ['nullable', 'string', 'max:80'],
            'phone' => ['required', 'string', 'regex:/^[0-9+\-\s()]{7,20}$/'],
            'email' => ['nullable', 'email:rfc', 'max:150'],
            'size' => ['nullable', Rule::in(['clinic', 'small', 'medium', 'large'])],
            'deployment' => ['nullable', Rule::in(['cloud', 'offline', 'not_sure'])],
            'modules' => ['nullable', 'array', 'max:20'],
            'modules.*' => ['string', Rule::in(array_keys(config('hms.modules')))],
            'message' => ['nullable', 'string', 'max:2000'],
        ], ['phone.regex' => 'Enter a valid phone number.']);

        // same phone within 10 minutes = double click / resend
        $dup = Inquiry::where('phone', $data['phone'])->where('created_at', '>', now()->subMinutes(10))->exists();
        if (! $dup) {
            RateLimiter::hit($key, 86400);
            Inquiry::create($data + ['ip' => $request->ip(), 'user_agent' => mb_substr((string) $request->userAgent(), 0, 255)]);
        }

        return response()->json(['message' => 'Thank you. We will contact you soon.']);
    }
}
