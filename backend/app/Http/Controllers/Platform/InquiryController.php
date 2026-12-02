<?php

namespace App\Http\Controllers\Platform;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Inquiry;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Platform admin: leads from the website — follow up, note, convert to a hospital. */
class InquiryController extends Controller
{
    public function index(Request $request)
    {
        $q = Inquiry::with('hospital:id,name,code')
            ->when($request->status, fn ($q, $s) => $q->where('status', $s))
            ->when($request->search, fn ($q, $s) => $q->where(fn ($w) => $w->where('name', 'like', "%{$s}%")
                ->orWhere('hospital_name', 'like', "%{$s}%")->orWhere('phone', 'like', "%{$s}%")->orWhere('city', 'like', "%{$s}%")))
            ->latest();

        return [
            'inquiries' => $q->paginate(30),
            'counts' => Inquiry::selectRaw('status, COUNT(*) as n')->groupBy('status')->pluck('n', 'status'),
            'statuses' => Inquiry::STATUSES,
        ];
    }

    public function show(Inquiry $inquiry)
    {
        return $inquiry->load('hospital:id,name,code');
    }

    public function update(Request $request, Inquiry $inquiry)
    {
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(array_keys(Inquiry::STATUSES))],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);
        $inquiry->update($data);
        AuditLog::record('inquiry.updated', $inquiry, $inquiry->getChanges());

        return $inquiry->load('hospital:id,name,code');
    }

    public function destroy(Inquiry $inquiry)
    {
        $inquiry->delete();
        AuditLog::record('inquiry.deleted', null, ['id' => $inquiry->id, 'hospital_name' => $inquiry->hospital_name]);

        return response()->noContent();
    }

    /** New leads waiting — for the menu badge. */
    public function pending()
    {
        return ['new' => Inquiry::where('status', 'new')->count()];
    }
}
