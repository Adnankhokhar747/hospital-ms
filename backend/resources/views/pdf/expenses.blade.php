@extends('pdf.layout')
@php($m = fn ($v) => number_format((float) $v, 2))
@section('content')
<table class="t" style="width:50%">
    <tr><th>Category</th><th class="r">Amount</th></tr>
    @foreach ($d['by_category'] as $cat => $amt)
        <tr><td>{{ $cat }}</td><td class="r">{{ $m($amt) }}</td></tr>
    @endforeach
    <tr class="total"><td>Total</td><td class="r">{{ $m($d['total']) }}</td></tr>
</table>
<table class="t">
    <tr><th>Date</th><th>Voucher</th><th>Category</th><th>Paid to</th><th>Details</th><th>Method / ref</th><th>By</th><th class="r">Amount</th></tr>
    @foreach ($d['rows'] as $x)
        <tr><td>{{ $x->expense_date->format('Y-m-d') }}</td><td>{{ $x->voucher_no }}</td><td>{{ $x->category?->name }}</td><td>{{ $x->paid_to }}</td><td>{{ $x->description }}</td><td>{{ $x->payment_method }} {{ $x->reference_no }}</td><td>{{ $x->creator?->name }}</td><td class="r">{{ $m($x->amount) }}</td></tr>
    @endforeach
    <tr class="total"><td colspan="7">Total</td><td class="r">{{ $m($d['total']) }}</td></tr>
</table>
@endsection
