<?php

namespace App\Http\Controllers\Assets;

use App\Http\Controllers\Controller;
use App\Models\Asset;
use App\Models\AssetCategory;
use App\Models\AssetMaintenance;
use App\Models\Department;
use App\Services\AssetService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AssetController extends Controller
{
    public const TYPES = ['furniture', 'equipment', 'it', 'vehicle', 'building', 'other'];
    public const STATUSES = ['in_use', 'in_store', 'under_maintenance', 'disposed'];
    public const CONDITIONS = ['new', 'good', 'fair', 'poor'];
    public const SERVICE_TYPES = ['preventive', 'repair', 'calibration', 'inspection'];

    public function __construct(protected AssetService $assets) {}

    public function meta()
    {
        return [
            'categories' => AssetCategory::orderBy('name')->get(),
            'departments' => Department::orderBy('name')->get(['id', 'name']),
            'types' => self::TYPES, 'statuses' => self::STATUSES, 'conditions' => self::CONDITIONS, 'service_types' => self::SERVICE_TYPES,
            'next_code' => $this->assets->nextCode(),
        ];
    }

    public function summary()
    {
        return $this->assets->summary();
    }

    public function index(Request $request)
    {
        return Asset::with('category:id,name,type', 'department:id,name')
            ->when($request->category_id, fn ($q, $id) => $q->where('asset_category_id', $id))
            ->when($request->department_id, fn ($q, $id) => $q->where('department_id', $id))
            ->when($request->status, fn ($q, $s) => $q->where('status', $s), fn ($q) => $request->boolean('include_disposed') ? $q : $q->where('status', '!=', 'disposed'))
            ->when($request->search, fn ($q, $s) => $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")->orWhere('asset_code', 'like', "%{$s}%")
                ->orWhere('serial_no', 'like', "%{$s}%")->orWhere('location', 'like', "%{$s}%")->orWhere('brand', 'like', "%{$s}%")))
            ->orderBy('asset_code')->limit(1000)->get()
            ->map(fn (Asset $a) => $a->present())
            ->when($request->boolean('attention'), fn ($c) => $c->filter(fn ($a) => $a['alerts'])->values());
    }

    public function show(Asset $asset)
    {
        return $asset->load('category', 'department:id,name', 'maintenances.creator:id,name', 'creator:id,name')->present()
            + ['schedule' => $this->assets->schedule($asset)];
    }

    public function store(Request $request)
    {
        $asset = $this->assets->create($this->validated($request), $request->user()->id);

        return response()->json($asset->present(), 201);
    }

    public function update(Request $request, Asset $asset)
    {
        abort_if($asset->status === 'disposed', 422, 'A disposed asset cannot be edited.');

        return $this->assets->update($asset, $this->validated($request, $asset))->present();
    }

    public function destroy(Asset $asset)
    {
        abort_if($asset->maintenances()->exists(), 422, 'This asset has a maintenance history. Dispose it instead of deleting.');
        $asset->delete();

        return response()->noContent();
    }

    public function dispose(Request $request, Asset $asset)
    {
        abort_if($asset->status === 'disposed', 422, 'Already disposed.');
        $data = $request->validate([
            'disposed_on' => ['required', 'date', 'before_or_equal:today'],
            'disposal_value' => ['nullable', 'numeric', 'min:0'],
            'disposal_note' => ['nullable', 'string', 'max:255'],
        ]);

        return $this->assets->dispose($asset, $data)->present();
    }

    public function storeMaintenance(Request $request, Asset $asset)
    {
        $data = $request->validate([
            'service_date' => ['required', 'date', 'before_or_equal:today'],
            'type' => ['required', Rule::in(self::SERVICE_TYPES)],
            'description' => ['required', 'string', 'max:255'],
            'vendor' => ['nullable', 'string', 'max:120'],
            'cost' => ['nullable', 'numeric', 'min:0'],
            'payment_method' => ['nullable', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
            'next_due_date' => ['nullable', 'date', 'after:service_date'],
            'asset_status' => ['nullable', Rule::in(['in_use', 'in_store', 'under_maintenance'])],
        ]);
        $this->assets->addMaintenance($asset, $data, $request->user()->id);

        return $this->show($asset->fresh());
    }

    public function destroyMaintenance(Asset $asset, AssetMaintenance $maintenance)
    {
        abort_unless($maintenance->asset_id === $asset->id, 404);
        $this->assets->deleteMaintenance($maintenance);

        return $this->show($asset->fresh());
    }

    // ---------- categories ----------
    public function storeCategory(Request $request)
    {
        return response()->json(AssetCategory::create($this->categoryData($request)), 201);
    }

    public function updateCategory(Request $request, AssetCategory $category)
    {
        $category->update($this->categoryData($request, $category));

        return $category;
    }

    public function destroyCategory(AssetCategory $category)
    {
        abort_if($category->assets()->exists(), 422, 'Assets use this category.');
        $category->delete();

        return response()->noContent();
    }

    public function importDefaults()
    {
        return ['created' => $this->assets->importDefaults()];
    }

    protected function categoryData(Request $request, ?AssetCategory $c = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:80', Rule::unique('asset_categories')->where('hospital_id', $request->user()->hospital_id)->ignore($c?->id)],
            'type' => ['required', Rule::in(self::TYPES)],
            'useful_life_years' => ['required', 'integer', 'min:1', 'max:50'],
            'is_active' => ['boolean'],
        ]);
    }

    protected function validated(Request $request, ?Asset $asset = null): array
    {
        $hid = $request->user()->hospital_id;

        return $request->validate([
            'asset_code' => ['nullable', 'string', 'max:30', Rule::unique('assets')->where('hospital_id', $hid)->ignore($asset?->id)],
            'name' => ['required', 'string', 'max:150'],
            'asset_category_id' => ['required', 'integer', Rule::exists('asset_categories', 'id')->where('hospital_id', $hid)],
            'department_id' => ['nullable', 'integer', Rule::exists('departments', 'id')->where('hospital_id', $hid)],
            'location' => ['nullable', 'string', 'max:120'],
            'assigned_to' => ['nullable', 'string', 'max:120'],
            'quantity' => ['required', 'integer', 'min:1', 'max:100000'],
            'brand' => ['nullable', 'string', 'max:80'],
            'model' => ['nullable', 'string', 'max:80'],
            'serial_no' => ['nullable', 'string', 'max:80'],
            'vendor' => ['nullable', 'string', 'max:120'],
            'vendor_phone' => ['nullable', 'string', 'max:30'],
            'invoice_no' => ['nullable', 'string', 'max:60'],
            'purchase_date' => ['required', 'date', 'before_or_equal:today'],
            'purchase_cost' => ['required', 'numeric', 'min:0'],
            'payment_method' => ['nullable', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
            'useful_life_years' => ['nullable', 'integer', 'min:1', 'max:50'],
            'salvage_value' => ['nullable', 'numeric', 'min:0'],
            'warranty_until' => ['nullable', 'date'],
            'amc_until' => ['nullable', 'date'],
            'next_service_date' => ['nullable', 'date'],
            'condition' => ['required', Rule::in(self::CONDITIONS)],
            'status' => ['required', Rule::in(['in_use', 'in_store', 'under_maintenance'])],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
    }
}
