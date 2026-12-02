<?php

namespace App\Http\Controllers\Hrm;

use App\Http\Controllers\Controller;
use App\Models\Department;
use App\Models\Holiday;
use App\Models\LeaveRequest;
use App\Models\LeaveType;
use App\Services\HrmService;
use App\Support\Tenant;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Departments, leave types and holidays. */
class HrSetupController extends Controller
{
    public function index(Request $request)
    {
        $year = $request->integer('year', (int) today()->year);

        return [
            'departments' => Department::withCount(['employees' => fn ($q) => $q->where('status', 'active')])->orderBy('name')->get(),
            'leave_types' => LeaveType::orderBy('id')->get(),
            'holidays' => Holiday::whereYear('date', $year)->orderBy('date')->get(),
        ];
    }

    public function importDefaults(HrmService $hrm)
    {
        $hrm->importDefaults();

        return $this->index(request());
    }

    public function storeDepartment(Request $request)
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:100', Rule::unique('departments')->where('hospital_id', Tenant::id())]]);

        return response()->json(Department::create($data), 201);
    }

    public function updateDepartment(Request $request, Department $department)
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:100', Rule::unique('departments')->where('hospital_id', Tenant::id())->ignore($department->id)]]);
        $department->update($data);

        return $department;
    }

    public function destroyDepartment(Department $department)
    {
        if ($department->employees()->exists()) {
            throw ValidationException::withMessages(['department' => 'Move its employees to another department first.']);
        }
        $department->delete();

        return response()->noContent();
    }

    public function storeLeaveType(Request $request)
    {
        return response()->json(LeaveType::create($this->leaveTypeData($request)), 201);
    }

    public function updateLeaveType(Request $request, LeaveType $leaveType)
    {
        $leaveType->update($this->leaveTypeData($request, $leaveType));

        return $leaveType;
    }

    public function destroyLeaveType(LeaveType $leaveType)
    {
        if (LeaveRequest::where('leave_type_id', $leaveType->id)->exists()) {
            $leaveType->update(['is_active' => false]);

            return response()->json(['message' => 'Leave type is in use, so it was deactivated.']);
        }
        $leaveType->delete();

        return response()->noContent();
    }

    protected function leaveTypeData(Request $request, ?LeaveType $type = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:60', Rule::unique('leave_types')->where('hospital_id', Tenant::id())->ignore($type?->id)],
            'days_per_year' => ['required', 'integer', 'min:0', 'max:366'],
            'is_paid' => ['required', 'boolean'],
            'is_active' => ['boolean'],
        ]);
    }

    public function storeHoliday(Request $request)
    {
        $data = $request->validate([
            'date' => ['required', 'date', Rule::unique('holidays')->where('hospital_id', Tenant::id())],
            'name' => ['required', 'string', 'max:100'],
        ]);

        return response()->json(Holiday::create($data), 201);
    }

    public function destroyHoliday(Holiday $holiday)
    {
        $holiday->delete();

        return response()->noContent();
    }
}
