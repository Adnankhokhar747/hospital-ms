<?php

namespace App\Http\Controllers\Hospital;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Hospital;
use App\Models\User;
use App\Support\Tenant;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Hospital admin: contact details printed on slips, slip language, auto logout; and the activity log. */
class SettingsController extends Controller
{
    public function show()
    {
        $h = Tenant::get();

        return ['phone' => $h->phone, 'email' => $h->email, 'address' => $h->address] + $h->allSettings();
    }

    public function update(Request $request)
    {
        $data = $request->validate([
            'phone' => ['nullable', 'string', 'max:50'],
            'email' => ['nullable', 'email', 'max:150'],
            'address' => ['nullable', 'string', 'max:300'],
            'slip_language' => ['required', Rule::in(['en', 'ur', 'both'])],
            'slip_footer' => ['nullable', 'string', 'max:200'],
            'idle_minutes' => ['required', 'integer', 'min:0', 'max:480'],
        ]);
        $h = Tenant::get();
        $h->fill(collect($data)->only(['phone', 'email', 'address'])->all());
        $h->settings = array_merge($h->settings ?? [], collect($data)->only(array_keys(Hospital::SETTING_DEFAULTS))->all());
        $h->save();
        AuditLog::record('settings.updated', $h, $data);

        return $this->show();
    }

    /** Who did what: audit trail of this hospital (admin only). */
    public function activity(Request $request)
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date']]);
        $from = $request->input('from', today()->subDays(6)->toDateString());
        $to = $request->input('to', today()->toDateString());

        $logs = AuditLog::with('user:id,name,role')->where('hospital_id', Tenant::id())
            ->whereDate('created_at', '>=', $from)->whereDate('created_at', '<=', $to)
            ->when($request->user_id, fn ($q, $id) => $q->where('user_id', $id))
            ->when($request->action, fn ($q, $a) => $q->where('action', 'like', "{$a}%"))
            ->latest('id')->paginate(50);

        $logs->getCollection()->transform(fn ($l) => $l->toArray() + [
            'subject' => $l->subject_type ? class_basename($l->subject_type).' #'.$l->subject_id : null,
        ]);

        return [
            'logs' => $logs,
            'users' => User::where('hospital_id', Tenant::id())->orderBy('name')->get(['id', 'name', 'role']),
            'actions' => AuditLog::where('hospital_id', Tenant::id())->distinct()->orderBy('action')->pluck('action')
                ->map(fn ($a) => explode('.', $a)[0])->unique()->values(),
        ];
    }
}
