@extends('pdf.layout')
@php($m = fn ($v) => number_format((float) $v, 2))
@section('content')
<table class="t">
    <tr><th>Received</th><th>Refunded</th><th>Net collection</th><th>Doctor payouts</th><th>Supplier payments</th><th>Salaries + advances</th><th>Expenses</th><th>Cash in hand</th></tr>
    <tr class="b">
        <td>{{ $m($c['received']) }}</td><td>{{ $m($c['refunded']) }}</td><td>{{ $m($c['net']) }}</td>
        <td>{{ $m($c['doctor_payouts']) }}</td><td>{{ $m($c['supplier_payments']) }}</td><td>{{ $m($c['salaries'] + $c['advances']) }}</td>
        <td>{{ $m($c['expenses']) }}</td><td>{{ $m($c['cash_in_hand']) }}</td>
    </tr>
</table>
<p class="muted">Cash in hand = cash received − cash refunds − everything paid out in cash (doctors {{ $m($c['doctor_payouts_cash']) }}, suppliers {{ $m($c['supplier_payments_cash']) }}, salaries {{ $m($c['salaries_cash']) }}, advances {{ $m($c['advances_cash']) }}, expenses {{ $m($c['expenses_cash']) }}).</p>

<table style="width:100%"><tr>
<td style="width:48%;vertical-align:top">
    <table class="t"><tr><th>By payment method</th><th class="r">Net</th></tr>
        @foreach ($c['by_method'] as $k => $v)<tr><td>{{ $k }}</td><td class="r">{{ $m($v) }}</td></tr>@endforeach
    </table>
</td><td></td>
<td style="width:48%;vertical-align:top">
    <table class="t"><tr><th>By user (cash closing)</th><th class="r">Net</th></tr>
        @foreach ($c['by_user'] as $k => $v)<tr><td>{{ $k }}</td><td class="r">{{ $m($v) }}</td></tr>@endforeach
    </table>
</td></tr></table>

<h3>Collections</h3>
<table class="t">
    <tr><th>Date</th><th>Patient / customer</th><th>Description</th><th>Method</th><th class="r">In</th><th class="r">Out</th><th>User</th></tr>
    @foreach ($c['entries'] as $e)
        <tr><td>{{ $e['date'] }}</td><td>{{ $e['party'] }}</td><td>{{ $e['description'] }}</td><td>{{ $e['method'] }} {{ $e['reference_no'] }}</td>
            <td class="r">{{ $e['in'] ? $m($e['in']) : '' }}</td><td class="r">{{ $e['out'] ? $m($e['out']) : '' }}</td><td>{{ $e['user'] }}</td></tr>
    @endforeach
    <tr class="total"><td colspan="4">Total</td><td class="r">{{ $m($c['received']) }}</td><td class="r">{{ $m($c['refunded']) }}</td><td></td></tr>
</table>

@if (count($c['expense_rows']))
<h3>Expenses</h3>
<table class="t">
    <tr><th>Date</th><th>Voucher</th><th>Category</th><th>Paid to / details</th><th>Method</th><th class="r">Amount</th></tr>
    @foreach ($c['expense_rows'] as $x)
        <tr><td>{{ $x->expense_date->format('Y-m-d') }}</td><td>{{ $x->voucher_no }}</td><td>{{ $x->category?->name }}</td><td>{{ $x->paid_to }} {{ $x->description }}</td><td>{{ $x->payment_method }} {{ $x->reference_no }}</td><td class="r">{{ $m($x->amount) }}</td></tr>
    @endforeach
</table>
@endif

@if (count($c['payouts']))
<h3>Doctor payouts</h3>
<table class="t">
    <tr><th>Date</th><th>Voucher</th><th>Doctor</th><th>Method</th><th class="r">Amount</th></tr>
    @foreach ($c['payouts'] as $p)
        <tr><td>{{ $p->payout_date->format('Y-m-d') }}</td><td>{{ $p->voucher_no }}</td><td>{{ $p->doctor?->name }}</td><td>{{ $p->payment_method }} {{ $p->reference_no }}</td><td class="r">{{ $m($p->amount) }}</td></tr>
    @endforeach
</table>
@endif

@if (count($c['supplier_payment_rows']))
<h3>Supplier payments</h3>
<table class="t">
    <tr><th>Date</th><th>Voucher</th><th>Supplier</th><th>Method</th><th class="r">Amount</th></tr>
    @foreach ($c['supplier_payment_rows'] as $p)
        <tr><td>{{ $p->payment_date->format('Y-m-d') }}</td><td>{{ $p->voucher_no }}</td><td>{{ $p->supplier?->name }}</td><td>{{ $p->payment_method }} {{ $p->reference_no }}</td><td class="r">{{ $m($p->amount) }}</td></tr>
    @endforeach
</table>
@endif
<br><br>
<table style="width:100%"><tr><td style="width:40%;border-top:1px solid #555;text-align:center">Prepared by</td><td></td><td style="width:40%;border-top:1px solid #555;text-align:center">Checked by</td></tr></table>
@endsection
