<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>{{ $title }}</title>
<style>
    @page { margin: 28px 32px; }
    body { font-family: DejaVu Sans, sans-serif; font-size: 10.5px; color: #111; }
    .head { border-bottom: 2px solid #0f766e; padding-bottom: 6px; margin-bottom: 12px; }
    .head table { width: 100%; }
    .hname { font-size: 17px; font-weight: bold; color: #0f766e; }
    .muted { color: #666; }
    .title { font-size: 13px; font-weight: bold; text-align: right; }
    table.t { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    table.t th { background: #f1f5f9; text-align: left; padding: 4px 5px; border-bottom: 1px solid #cbd5e1; font-size: 9.5px; }
    table.t td { padding: 3px 5px; border-bottom: 1px solid #e2e8f0; }
    .r { text-align: right; }
    .b { font-weight: bold; }
    .total td { font-weight: bold; border-top: 1px solid #334155; background: #f8fafc; }
    .box { border: 1px solid #cbd5e1; padding: 6px 8px; margin-bottom: 10px; }
    .green { color: #047857; } .red { color: #b91c1c; }
    h3 { font-size: 11.5px; margin: 10px 0 4px; }
    .foot { position: fixed; bottom: -14px; left: 0; right: 0; font-size: 8.5px; color: #888; text-align: center; }
</style>
</head>
<body>
<div class="head">
    <table><tr>
        <td><div class="hname">{{ $hospital->name }}</div><div class="muted">{{ $hospital->address }} {{ $hospital->phone ? '· '.$hospital->phone : '' }}</div></td>
        <td class="title">{{ $title }}<div class="muted" style="font-weight:normal">{{ $subtitle ?? '' }}</div></td>
    </tr></table>
</div>
@yield('content')
<div class="foot">Printed {{ now()->format('d M Y H:i') }} by {{ auth()->user()?->name }}</div>
</body>
</html>
