<?php

namespace Tests\Feature;

use App\Models\Hospital;
use App\Models\User;
use App\Support\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class HrmTest extends TestCase
{
    use RefreshDatabase;

    protected Hospital $h;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-10 10:00:00');
        $this->h = Hospital::create(['name' => 'H', 'code' => 'H1', 'status' => 'active', 'modules' => ['hrm', 'reports', 'opd'], 'max_employees' => 3]);
        Sanctum::actingAs($this->user('hr'));
        $this->postJson('/api/hrm/setup/defaults')->assertOk();
    }

    protected function tearDown(): void
    {
        Tenant::set(null);
        Carbon::setTestNow();
        parent::tearDown();
    }

    protected function user(string $role): User
    {
        return User::create(['hospital_id' => $this->h->id, 'name' => $role, 'email' => $role.'@t.test', 'password' => 'secret123', 'role' => $role]);
    }

    protected function employee(array $extra = []): int
    {
        return $this->postJson('/api/hrm/employees', $extra + [
            'name' => 'Ali', 'employment_type' => 'permanent', 'join_date' => '2025-01-01', 'status' => 'active',
            'basic_salary' => 30000, 'duty_start' => '09:00',
            'components' => [
                ['name' => 'House Rent', 'type' => 'allowance', 'amount' => 6000],
                ['name' => 'EOBI', 'type' => 'deduction', 'amount' => 500],
            ],
        ])->assertCreated()->json('id');
    }

    protected function mark(int $emp, string $date, string $status, ?string $in = null): void
    {
        $this->postJson('/api/hrm/attendance', ['date' => $date, 'rows' => [['employee_id' => $emp, 'status' => $status, 'check_in' => $in]]])->assertOk();
    }

    protected function leaveType(string $name): int
    {
        return collect($this->getJson('/api/hrm/setup')->json('leave_types'))->firstWhere('name', $name)['id'];
    }

    public function test_employee_limit_counts_only_active_staff(): void
    {
        $a = $this->employee();
        $this->assertSame('EMP-0001', $this->getJson("/api/hrm/employees/{$a}")->json('emp_code'));
        $this->employee(['name' => 'B']);
        $this->employee(['name' => 'C']);
        $this->postJson('/api/hrm/employees', ['name' => 'D', 'employment_type' => 'permanent', 'join_date' => '2025-01-01', 'status' => 'active', 'basic_salary' => 1])
            ->assertStatus(422)->assertJsonValidationErrors('limit');

        // resigning needs a leaving date, then frees the slot
        $this->putJson("/api/hrm/employees/{$a}", ['name' => 'Ali', 'employment_type' => 'permanent', 'join_date' => '2025-01-01', 'status' => 'resigned', 'basic_salary' => 30000])
            ->assertStatus(422)->assertJsonValidationErrors('leave_date');
        $this->putJson("/api/hrm/employees/{$a}", ['name' => 'Ali', 'employment_type' => 'permanent', 'join_date' => '2025-01-01', 'status' => 'resigned', 'leave_date' => '2026-12-01', 'basic_salary' => 30000])
            ->assertOk();
        $this->employee(['name' => 'D']);
        $this->getJson('/api/dashboard')->assertJsonPath('usage.employees.used', 3);
    }

    public function test_late_is_derived_from_duty_time(): void
    {
        $e = $this->employee();
        $this->mark($e, '2026-12-01', 'present', '09:10'); // within 15 min grace
        $this->mark($e, '2026-12-02', 'present', '09:20');
        $sheet = $this->getJson('/api/hrm/attendance/sheet?month=2026-12')->assertOk();
        $this->assertSame(['1' => 'present', '2' => 'late'], $sheet->json('rows.0.marks'));

        // cannot mark future
        $this->postJson('/api/hrm/attendance', ['date' => '2026-12-11', 'rows' => [['employee_id' => $e, 'status' => 'present']]])->assertStatus(422);
    }

    public function test_leave_quota_approval_and_attendance(): void
    {
        $e = $this->employee();
        $casual = $this->leaveType('Casual Leave'); // 10 days
        $id = $this->postJson('/api/hrm/leaves', ['employee_id' => $e, 'leave_type_id' => $casual, 'from_date' => '2026-12-01', 'to_date' => '2026-12-08'])
            ->assertCreated()->assertJsonPath('days', 8)->json('id');
        // overlapping request refused
        $this->postJson('/api/hrm/leaves', ['employee_id' => $e, 'leave_type_id' => $casual, 'from_date' => '2026-12-08', 'to_date' => '2026-12-09'])->assertStatus(422);

        $this->postJson("/api/hrm/leaves/{$id}/approve")->assertOk()->assertJsonPath('status', 'approved');
        $this->assertSame(8, collect($this->getJson('/api/hrm/attendance/sheet?month=2026-12')->json('rows.0.marks'))->filter(fn ($s) => $s === 'leave')->count());

        // a day on approved leave is not overwritten by attendance marking
        $r = $this->postJson('/api/hrm/attendance', ['date' => '2026-12-02', 'rows' => [['employee_id' => $e, 'status' => 'absent']]])->assertOk();
        $this->assertSame(0, $r->json('saved'));

        // 8 used of 10: another 3 days needs force
        $id2 = $this->postJson('/api/hrm/leaves', ['employee_id' => $e, 'leave_type_id' => $casual, 'from_date' => '2026-12-20', 'to_date' => '2026-12-22'])->json('id');
        $this->postJson("/api/hrm/leaves/{$id2}/approve")->assertStatus(422);
        $this->postJson("/api/hrm/leaves/{$id2}/approve", ['force' => true])->assertOk();
        $bal = collect($this->getJson("/api/hrm/employees/{$e}/leave-balance")->json())->firstWhere('name', 'Casual Leave');
        $this->assertEquals(11, $bal['used']);

        // cancelling removes the leave marks
        $this->postJson("/api/hrm/leaves/{$id}/cancel")->assertOk();
        $this->assertCount(0, collect($this->getJson('/api/hrm/attendance/sheet?month=2026-12')->json('rows.0.marks'))->filter(fn ($s) => $s === 'leave' )->filter(fn ($s, $d) => $d <= 8));
    }

    public function test_payroll_calculation_finalize_and_pay(): void
    {
        $e = $this->employee(); // 30000 + 6000 rent = 36000; Nov has 30 days -> 1200 per day
        $this->mark($e, '2026-11-03', 'absent');
        $this->mark($e, '2026-11-04', 'absent');
        $this->mark($e, '2026-11-05', 'half_day');
        foreach (['06', '07', '09'] as $d) {
            $this->mark($e, "2026-11-{$d}", 'present', '09:45'); // 3 lates = 1 day cut
        }
        $unpaid = $this->leaveType('Unpaid Leave');
        $this->postJson('/api/hrm/leaves', ['employee_id' => $e, 'leave_type_id' => $unpaid, 'from_date' => '2026-11-20', 'to_date' => '2026-11-20', 'approve' => true])->assertCreated();
        $this->postJson('/api/hrm/advances', ['employee_id' => $e, 'amount' => 5000, 'installment' => 2000, 'payment_method' => 'cash', 'advance_date' => '2026-11-10'])->assertCreated();

        // a mid-month joiner gets pro-rata pay (joined 16 Nov: 15 days not employed)
        $j = $this->employee(['name' => 'New Joiner', 'join_date' => '2026-11-16', 'components' => []]); // 30000 -> 1000 per day

        $run = $this->postJson('/api/hrm/payroll/generate', ['month' => '2026-11'])->assertCreated();
        $slips = collect($run->json('payslips'))->keyBy('employee_id');
        $s = $slips[$e];
        // cut days: 2 absent + 1 unpaid + 0.5 half = 3.5 -> 4200; late 1 day -> 1200; EOBI 500; advance 2000
        $this->assertEquals(36000, $s['gross']);
        $this->assertEquals(4200, $s['attendance_deduction']);
        $this->assertEquals(1200, $s['late_deduction']);
        $this->assertEquals(2000, $s['advance_deduction']);
        $this->assertEquals(28100, $s['net']);
        $this->assertEquals(25.5, $s['payable_days']);
        $this->assertEquals(15000, $slips[$j]['net']);

        // bonus on the draft slip
        $this->putJson("/api/hrm/payslips/{$s['id']}", ['bonus' => 1000, 'remarks' => 'Eid'])->assertOk()->assertJsonPath('net', '29100.00');
        // regenerate keeps the manual bonus
        $runId = $run->json('id');
        $again = $this->postJson('/api/hrm/payroll/generate', ['month' => '2026-11'])->assertCreated();
        $this->assertEquals(29100, collect($again->json('payslips'))->firstWhere('employee_id', $e)['net']);

        // pay before finalize is refused; finalize locks leave changes in that month
        $this->postJson("/api/hrm/payroll/{$runId}/pay", ['payment_method' => 'cash'])->assertStatus(422);
        $this->postJson("/api/hrm/payroll/{$runId}/finalize")->assertOk()->assertJsonPath('status', 'finalized');
        $this->postJson('/api/hrm/leaves', ['employee_id' => $e, 'leave_type_id' => $unpaid, 'from_date' => '2026-11-25', 'to_date' => '2026-11-25', 'approve' => true])->assertStatus(422);
        $this->putJson("/api/hrm/payslips/{$s['id']}", ['bonus' => 5])->assertStatus(422);

        // accountant pays; bank needs reference
        Sanctum::actingAs($this->user('accountant'));
        $this->postJson("/api/hrm/payroll/{$runId}/pay", ['payment_method' => 'bank'])->assertStatus(422);
        $this->postJson("/api/hrm/payroll/{$runId}/pay", ['payment_method' => 'cash', 'slip_ids' => [$s['id']], 'paid_date' => '2026-12-10'])->assertOk()->assertJsonPath('paid', 1);
        $this->postJson('/api/hrm/employees', ['name' => 'X'])->assertForbidden();

        // advance outstanding 5000 - 2000
        $this->assertEquals(3000, $this->getJson("/api/hrm/employees/{$e}")->json('advance_outstanding'));

        // daily cash: 29100 salary paid in cash today
        Sanctum::actingAs($this->user('hospital_admin'));
        $cash = $this->getJson('/api/reports/daily-cash?from=2026-12-10&to=2026-12-10')->assertOk();
        $this->assertEquals(29100, $cash->json('salaries_cash'));
        $this->assertEquals(-29100, $cash->json('cash_in_hand'));
        $this->postJson("/api/hrm/payroll/{$runId}/reopen")->assertStatus(422); // a slip is paid

        $this->getJson('/api/hrm/reports/department-cost?month=2026-11')->assertOk()->assertJsonPath('net', 44100);
        $this->getJson('/api/hrm/dashboard')->assertOk()->assertJsonPath('unpaid_salaries', 15000);
    }

    public function test_roles_and_tenant_isolation(): void
    {
        $e = $this->employee();
        Sanctum::actingAs($this->user('receptionist'));
        $this->getJson('/api/hrm/employees')->assertForbidden();

        $other = Hospital::create(['name' => 'O', 'code' => 'O1', 'status' => 'active', 'modules' => ['hrm']]);
        Sanctum::actingAs(User::create(['hospital_id' => $other->id, 'name' => 'o', 'email' => 'o@t.test', 'password' => 'secret123', 'role' => 'hospital_admin']));
        $this->getJson("/api/hrm/employees/{$e}")->assertNotFound();
        $this->getJson('/api/hrm/employees')->assertOk()->assertJsonCount(0);
    }
}
