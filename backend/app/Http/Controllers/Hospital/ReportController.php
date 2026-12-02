<?php

namespace App\Http\Controllers\Hospital;

use App\Http\Controllers\Controller;
use App\Models\DoctorPayout;
use App\Models\EmployeeAdvance;
use App\Models\Payslip;
use App\Models\LabOrder;
use App\Models\PharmacyReturn;
use App\Models\PharmacySale;
use App\Models\SupplierPayment;
use App\Models\LedgerEntry;
use App\Models\Patient;
use App\Models\Visit;
use App\Services\CashBook;
use App\Support\Tenant;
use Illuminate\Http\Request;

class ReportController extends Controller
{
    protected function range(Request $request): array
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date', 'after_or_equal:from']]);

        return [$request->input('from', today()->toDateString()), $request->input('to', today()->toDateString())];
    }

    public function dashboard()
    {
        $today = today()->toDateString();
        $visits = Visit::where('visit_date', $today);

        return [
            'hospital' => Tenant::get()->only(['name', 'code']),
            'usage' => Tenant::get()->usage(),
            'today' => [
                'tokens' => (clone $visits)->where('status', '!=', 'cancelled')->count(),
                'waiting' => (clone $visits)->where('status', 'waiting')->count(),
                'completed' => (clone $visits)->where('status', 'completed')->count(),
                'cancelled' => (clone $visits)->where('status', 'cancelled')->count(),
                'new_patients' => Patient::whereDate('created_at', $today)->count(),
                'collection' => $this->cashFor($today, $today)['net'],
                'lab_orders' => LabOrder::where('order_date', $today)->where('status', '!=', 'cancelled')->count(),
                // reports not yet verified (any day), what the lab must finish
                'lab_pending' => LabOrder::whereIn('status', ['pending', 'collected', 'in_progress'])->count(),
                'admitted' => \App\Models\Admission::where('status', 'admitted')->count(),
                'beds_free' => \App\Models\Bed::where('status', 'available')->count(),
                'rx_today' => \App\Models\Prescription::whereDate('created_at', $today)->count(),
            ],
            'last_7_days' => collect(range(6, 0))->map(function ($i) {
                $d = today()->subDays($i)->toDateString();

                return [
                    'date' => $d,
                    'tokens' => Visit::where('visit_date', $d)->where('status', '!=', 'cancelled')->count(),
                    'collection' => $this->cashFor($d, $d)['net'],
                ];
            }),
        ];
    }

    /** Cash actually received minus refunds and every payment out (see CashBook). */
    public function dailyCash(Request $request)
    {
        [$from, $to] = $this->range($request);

        return app(CashBook::class)->summary($from, $to);
    }

    protected function cashFor(string $from, string $to): array
    {
        return app(CashBook::class)->cashFor($from, $to);
    }

    /** Doctor-wise OPD: tokens, fee, discount, collection, doctor share, hospital share. */
    public function doctorOpd(Request $request)
    {
        [$from, $to] = $this->range($request);

        $rows = Visit::with('doctor:id,name,specialization')
            ->whereBetween('visit_date', [$from, $to])
            ->where('status', '!=', 'cancelled')
            ->get()
            ->groupBy('doctor_id')
            ->map(function ($g) {
                $net = (float) $g->sum('net_amount');
                $docShare = (float) $g->sum('doctor_share');
                $refShare = (float) $g->sum('referral_share');

                return [
                    'doctor' => $g->first()->doctor,
                    'tokens' => $g->count(),
                    'new' => $g->where('visit_type', 'new')->count(),
                    'followup' => $g->where('visit_type', 'followup')->count(),
                    'gross' => round((float) $g->sum('fee'), 2),
                    'discount' => round((float) $g->sum('discount'), 2),
                    'net' => round($net, 2),
                    'received' => round((float) $g->sum('paid_amount'), 2),
                    'doctor_share' => round($docShare, 2),
                    'referral_share' => round($refShare, 2),
                    'hospital_share' => round($net - $docShare - $refShare, 2),
                ];
            })->values();

        return ['from' => $from, 'to' => $to, 'rows' => $rows, 'totals' => [
            'tokens' => $rows->sum('tokens'),
            'net' => round($rows->sum('net'), 2),
            'doctor_share' => round($rows->sum('doctor_share'), 2),
            'referral_share' => round($rows->sum('referral_share'), 2),
            'hospital_share' => round($rows->sum('hospital_share'), 2),
        ]];
    }

    /** Which doctor referred how many patients and earned how much. */
    public function referrals(Request $request)
    {
        [$from, $to] = $this->range($request);

        $rows = Visit::with('referredBy:id,name,type')
            ->whereNotNull('referred_by_id')
            ->whereBetween('visit_date', [$from, $to])
            ->where('status', '!=', 'cancelled')
            ->get()
            ->groupBy('referred_by_id')
            ->map(fn ($g) => [
                'doctor' => $g->first()->referredBy,
                'patients' => $g->pluck('patient_id')->unique()->count(),
                'visits' => $g->count(),
                'business' => round((float) $g->sum('net_amount'), 2),
                'commission' => round((float) $g->sum('referral_share'), 2),
            ])->values();

        return ['from' => $from, 'to' => $to, 'rows' => $rows];
    }

    /** Lab: test-wise count & amount, category totals, referring doctor commission. */
    public function labTests(Request $request)
    {
        [$from, $to] = $this->range($request);

        $orders = LabOrder::with('items:id,lab_order_id,lab_test_id,test_name,category,price', 'referredBy:id,name')
            ->whereBetween('order_date', [$from, $to])
            ->where('status', '!=', 'cancelled')
            ->get();

        $items = $orders->flatMap->items;
        $tests = $items->groupBy('test_name')->map(fn ($g, $name) => [
            'test' => $name,
            'category' => $g->first()->category,
            'count' => $g->count(),
            'amount' => round((float) $g->sum('price'), 2),
        ])->sortByDesc('count')->values();

        return [
            'from' => $from,
            'to' => $to,
            'orders' => $orders->count(),
            'tests_count' => $items->count(),
            'gross' => round((float) $orders->sum('gross'), 2),
            'discount' => round((float) $orders->sum('discount'), 2),
            'net' => round((float) $orders->sum('net_amount'), 2),
            'received' => round((float) $orders->sum('paid_amount'), 2),
            'due' => round((float) $orders->sum('net_amount') - (float) $orders->sum('paid_amount'), 2),
            'doctor_commission' => round((float) $orders->sum('referral_share'), 2),
            'tests' => $tests,
            'categories' => $tests->groupBy('category')->map(fn ($g) => ['count' => $g->sum('count'), 'amount' => round($g->sum('amount'), 2)]),
            'by_doctor' => $orders->whereNotNull('referred_by_id')->groupBy('referred_by_id')->map(fn ($g) => [
                'doctor' => $g->first()->referredBy?->name,
                'orders' => $g->count(),
                'business' => round((float) $g->sum('net_amount'), 2),
                'commission' => round((float) $g->sum('referral_share'), 2),
            ])->values(),
        ];
    }

    /** Patients who still owe money. */
    public function dues()
    {
        return LedgerEntry::query()
            ->selectRaw('patient_id, SUM(debit) - SUM(credit) as balance, MAX(entry_date) as last_entry')
            ->groupBy('patient_id')
            ->havingRaw('SUM(debit) - SUM(credit) > 0.009')
            ->with('patient:id,mr_no,name,phone')
            ->orderByDesc('balance')
            ->get();
    }
}
