@extends('pdf.layout')
@php($m = fn ($v) => number_format((float) $v, 2))
@php($e = $slip->employee)
@section('content')
<table class="t">
    <tr><td style="width:18%" class="muted">Employee</td><td class="b">{{ $e->name }} ({{ $e->emp_code }})</td><td style="width:18%" class="muted">CNIC</td><td>{{ $e->cnic }}</td></tr>
    <tr><td class="muted">Designation</td><td>{{ $e->designation }}</td><td class="muted">Department</td><td>{{ $e->department?->name }}</td></tr>
    <tr><td class="muted">Joining date</td><td>{{ $e->join_date?->format('Y-m-d') }}</td><td class="muted">Bank</td><td>{{ $e->bank_name }} {{ $e->account_no }}</td></tr>
    <tr><td class="muted">Days payable</td><td>{{ $slip->payable_days }} / {{ $slip->days_in_month }}</td><td class="muted">Attendance</td>
        <td>P {{ $slip->present_days }} · Late {{ $slip->late_days }} · Half {{ $slip->half_days }} · Absent {{ $slip->absent_days }} · Leave {{ $slip->paid_leave_days }} paid / {{ $slip->unpaid_leave_days }} unpaid</td></tr>
</table>
<table style="width:100%"><tr>
<td style="width:49%;vertical-align:top">
    <table class="t">
        <tr><th>Earnings</th><th class="r">Rs</th></tr>
        <tr><td>Basic salary</td><td class="r">{{ $m($slip->basic) }}</td></tr>
        @foreach ($slip->allowances ?? [] as $a)<tr><td>{{ $a['name'] }}</td><td class="r">{{ $m($a['amount']) }}</td></tr>@endforeach
        @if ((float) $slip->bonus)<tr><td>Bonus / incentive</td><td class="r">{{ $m($slip->bonus) }}</td></tr>@endif
        <tr class="total"><td>Gross</td><td class="r">{{ $m($slip->gross) }}</td></tr>
    </table>
</td><td></td>
<td style="width:49%;vertical-align:top">
    <table class="t">
        <tr><th>Deductions</th><th class="r">Rs</th></tr>
        @if ((float) $slip->attendance_deduction)<tr><td>Absent / unpaid days</td><td class="r">{{ $m($slip->attendance_deduction) }}</td></tr>@endif
        @if ((float) $slip->late_deduction)<tr><td>Late coming</td><td class="r">{{ $m($slip->late_deduction) }}</td></tr>@endif
        @foreach ($slip->fixed_deductions ?? [] as $d)<tr><td>{{ $d['name'] }}</td><td class="r">{{ $m($d['amount']) }}</td></tr>@endforeach
        @if ((float) $slip->advance_deduction)<tr><td>Advance recovery</td><td class="r">{{ $m($slip->advance_deduction) }}</td></tr>@endif
        @if ((float) $slip->other_deduction)<tr><td>Other deduction</td><td class="r">{{ $m($slip->other_deduction) }}</td></tr>@endif
        <tr class="total"><td>Total deductions</td><td class="r">{{ $m($slip->total_deductions) }}</td></tr>
    </table>
</td></tr></table>
<div class="box b" style="font-size:13px">Net salary: Rs {{ $m($slip->net) }}</div>
<p>{{ $slip->status === 'paid' ? 'Paid on '.$slip->paid_date?->format('Y-m-d').' by '.$slip->payment_method.($slip->reference_no ? ' (ref '.$slip->reference_no.')' : '') : 'Not paid yet' }}
   @if ($slip->remarks) · Remarks: {{ $slip->remarks }} @endif</p>
<br><br><br>
<table style="width:100%"><tr><td style="width:40%;border-top:1px solid #555;text-align:center">Employee signature</td><td></td><td style="width:40%;border-top:1px solid #555;text-align:center">Authorized signature</td></tr></table>
@endsection
