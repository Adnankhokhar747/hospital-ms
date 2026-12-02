@extends('pdf.layout')
@php($m = fn ($v) => number_format((float) $v, 2))
@section('content')
<table class="t">
    <tr><th colspan="2">Income</th></tr>
    <tr><td>OPD consultation fees</td><td class="r">{{ $m($pl['income']['opd']) }}</td></tr>
    @if(($pl['income']['ipd'] ?? 0) != 0)<tr><td>Indoor / IPD</td><td class="r">{{ $m($pl['income']['ipd']) }}</td></tr>@endif
    <tr><td>Laboratory</td><td class="r">{{ $m($pl['income']['laboratory']) }}</td></tr>
    <tr><td>Medical store sales (net of returns)</td><td class="r">{{ $m($pl['income']['pharmacy']) }}</td></tr>
    @if(($pl['income']['panel_deductions'] ?? 0) != 0)<tr><td>Less: panel deductions</td><td class="r">{{ $m($pl['income']['panel_deductions']) }}</td></tr>@endif
    <tr class="total"><td>Total income</td><td class="r">{{ $m($pl['income']['total']) }}</td></tr>
</table>
<table class="t">
    <tr><th colspan="2">Direct costs</th></tr>
    <tr><td>Doctor OPD share</td><td class="r">{{ $m($pl['direct_costs']['doctor_opd_share']) }}</td></tr>
    <tr><td>Referral commission (OPD + lab)</td><td class="r">{{ $m($pl['direct_costs']['referral_commission']) }}</td></tr>
    <tr><td>Doctor bonus less deductions</td><td class="r">{{ $m($pl['direct_costs']['doctor_bonus_less_deductions']) }}</td></tr>
    <tr><td>Cost of medicines sold</td><td class="r">{{ $m($pl['direct_costs']['medicine_cost']) }}</td></tr>
    <tr class="total"><td>Total direct costs</td><td class="r">{{ $m($pl['direct_costs']['total']) }}</td></tr>
    <tr class="total"><td>Gross profit</td><td class="r">{{ $m($pl['gross_profit']) }}</td></tr>
</table>
<table class="t">
    <tr><th colspan="2">Operating expenses</th></tr>
    <tr><td>Salaries ({{ $pl['operating_expenses']['payroll_months'] ? implode(', ', $pl['operating_expenses']['payroll_months']) : 'no finalized payroll in period' }})</td><td class="r">{{ $m($pl['operating_expenses']['salaries']) }}</td></tr>
    @foreach ($pl['operating_expenses']['by_category'] as $cat => $amt)
        <tr><td>{{ $cat }}</td><td class="r">{{ $m($amt) }}</td></tr>
    @endforeach
    @if (($pl['operating_expenses']['depreciation'] ?? 0) > 0)
        <tr><td>Depreciation of fixed assets</td><td class="r">{{ $m($pl['operating_expenses']['depreciation']) }}</td></tr>
    @endif
    <tr class="total"><td>Total operating expenses</td><td class="r">{{ $m($pl['operating_expenses']['total']) }}</td></tr>
</table>
<div class="box b" style="font-size:13px">
    Net {{ $pl['net_profit'] >= 0 ? 'profit' : 'loss' }}:
    <span class="{{ $pl['net_profit'] >= 0 ? 'green' : 'red' }}">Rs {{ $m(abs($pl['net_profit'])) }}</span>
    @if ($pl['margin'] !== null)<span class="muted" style="font-weight:normal"> ({{ $pl['margin'] }}% of income)</span>@endif
</div>
<p class="muted">Accrual basis. Salaries are counted for finalized payroll months that start inside the period. Medicine purchases become cost only when sold.</p>
@endsection
