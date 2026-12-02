<?php

namespace App\Http\Controllers\Hospital;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\LabOrderItem;
use App\Models\LabTest;
use App\Services\LabService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Lab test catalog (price list + parameters & normal ranges). */
class LabTestController extends Controller
{
    public function index(Request $request)
    {
        return LabTest::query()
            ->when($request->search, fn ($q, $s) => $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")->orWhere('code', 'like', "%{$s}%")))
            ->when($request->category, fn ($q, $c) => $q->where('category', $c))
            ->when($request->boolean('active'), fn ($q) => $q->where('is_active', true))
            ->withCount('parameters')
            ->orderBy('category')->orderBy('name')
            ->get();
    }

    public function categories()
    {
        return LabTest::distinct()->orderBy('category')->pluck('category');
    }

    public function show(LabTest $test)
    {
        return $test->load('parameters');
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        $test = DB::transaction(function () use ($data) {
            $test = LabTest::create(collect($data)->except('parameters')->all());
            $this->syncParameters($test, $data['parameters']);

            return $test;
        });
        AuditLog::record('lab_test.created', $test);

        return response()->json($test->load('parameters'), 201);
    }

    public function update(Request $request, LabTest $test)
    {
        $data = $this->validated($request, $test);
        DB::transaction(function () use ($test, $data) {
            $test->update(collect($data)->except('parameters')->all());
            $this->syncParameters($test, $data['parameters']);
        });
        AuditLog::record('lab_test.updated', $test, $test->getChanges());

        return $test->load('parameters');
    }

    public function destroy(LabTest $test)
    {
        if (LabOrderItem::where('lab_test_id', $test->id)->exists()) {
            $test->update(['is_active' => false]);

            return response()->json(['message' => 'Test has been ordered before, so it was deactivated instead of deleted.']);
        }
        $test->delete();

        return response()->noContent();
    }

    public function importDefaults(LabService $lab)
    {
        $count = $lab->importDefaults();
        AuditLog::record('lab_test.import_defaults', null, ['count' => $count]);

        return ['imported' => $count];
    }

    protected function syncParameters(LabTest $test, array $params): void
    {
        $keep = [];
        foreach (array_values($params) as $i => $p) {
            $attrs = collect($p)->except('id')->all() + ['sort_order' => $i];
            $param = ! empty($p['id']) ? $test->parameters()->whereKey($p['id'])->first() : null;
            $param ? $param->update($attrs) : $param = $test->parameters()->create($attrs);
            $keep[] = $param->id;
        }
        // old results keep their snapshot; FK is nullOnDelete
        $test->parameters()->whereNotIn('id', $keep)->delete();
    }

    protected function validated(Request $request, ?LabTest $test = null): array
    {
        $num = ['nullable', 'numeric'];

        return $request->validate([
            'code' => ['nullable', 'string', 'max:20'],
            'name' => ['required', 'string', 'max:150'],
            'category' => ['required', 'string', 'max:80'],
            'sample_type' => ['nullable', 'string', 'max:80'],
            'price' => ['required', 'numeric', 'min:0'],
            'turnaround_hours' => ['nullable', 'integer', 'min:0', 'max:1000'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'is_active' => ['boolean'],
            'parameters' => ['required', 'array', 'min:1'],
            'parameters.*.id' => ['nullable', 'integer'],
            'parameters.*.name' => ['required', 'string', 'max:120'],
            'parameters.*.unit' => ['nullable', 'string', 'max:30'],
            'parameters.*.result_type' => ['required', Rule::in(['numeric', 'text'])],
            'parameters.*.min_value' => $num,
            'parameters.*.max_value' => $num,
            'parameters.*.female_min' => $num,
            'parameters.*.female_max' => $num,
            'parameters.*.normal_text' => ['nullable', 'string', 'max:120'],
            'parameters.*.options' => ['nullable', 'string', 'max:255'],
        ]);
    }
}
