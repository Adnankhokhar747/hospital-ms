<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * HRM & payroll: departments, employees (count toward the hospital's max_employees),
 * salary structure, attendance, leave, holidays, advances/loans, monthly payroll and payslips.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('departments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->timestamps();
            $table->unique(['hospital_id', 'name']);
        });

        Schema::create('employees', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('emp_code');
            $table->string('name');
            $table->string('father_name')->nullable();
            $table->string('cnic', 20)->nullable();
            $table->string('phone', 30)->nullable();
            $table->string('email')->nullable();
            $table->text('address')->nullable();
            $table->string('gender', 10)->nullable();
            $table->date('dob')->nullable();
            $table->foreignId('department_id')->nullable()->constrained()->nullOnDelete();
            $table->string('designation')->nullable();
            $table->string('employment_type')->default('permanent'); // permanent, contract, part_time, daily_wage
            $table->date('join_date');
            $table->date('leave_date')->nullable();
            $table->string('status')->default('active'); // active, resigned, terminated
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete(); // optional login link
            $table->foreignId('doctor_id')->nullable()->constrained()->nullOnDelete(); // salaried doctor
            $table->decimal('basic_salary', 12, 2)->default(0);
            $table->string('duty_start', 5)->nullable(); // HH:MM, used to flag late
            $table->string('duty_end', 5)->nullable();
            $table->string('bank_name')->nullable();
            $table->string('account_no')->nullable();
            $table->string('emergency_contact')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->unique(['hospital_id', 'emp_code']);
            $table->index(['hospital_id', 'status']);
        });

        // Fixed monthly allowances / deductions (house rent, medical, EOBI, tax ...)
        Schema::create('employee_salary_components', function (Blueprint $table) {
            $table->id();
            $table->foreignId('employee_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('type'); // allowance, deduction
            $table->decimal('amount', 12, 2);
            $table->timestamps();
        });

        Schema::create('attendances', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('employee_id')->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->string('status'); // present, absent, late, half_day, leave, off
            $table->string('check_in', 5)->nullable();
            $table->string('check_out', 5)->nullable();
            $table->foreignId('leave_request_id')->nullable();
            $table->string('note')->nullable();
            $table->foreignId('marked_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['employee_id', 'date']);
            $table->index(['hospital_id', 'date']);
        });

        Schema::create('holidays', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->string('name');
            $table->timestamps();
            $table->unique(['hospital_id', 'date']);
        });

        Schema::create('leave_types', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->unsignedSmallInteger('days_per_year')->default(0); // 0 = no fixed quota
            $table->boolean('is_paid')->default(true);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['hospital_id', 'name']);
        });

        Schema::create('leave_requests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('employee_id')->constrained()->cascadeOnDelete();
            $table->foreignId('leave_type_id')->constrained()->cascadeOnDelete();
            $table->date('from_date');
            $table->date('to_date');
            $table->decimal('days', 5, 1);
            $table->string('reason')->nullable();
            $table->string('status')->default('pending'); // pending, approved, rejected, cancelled
            $table->foreignId('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('decided_at')->nullable();
            $table->string('decision_note')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['hospital_id', 'status']);
        });

        Schema::create('employee_advances', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('employee_id')->constrained()->cascadeOnDelete();
            $table->string('voucher_no');
            $table->date('advance_date');
            $table->decimal('amount', 12, 2);
            $table->decimal('installment', 12, 2); // recovered from each salary until cleared
            $table->string('payment_method')->default('cash');
            $table->string('reference_no')->nullable();
            $table->string('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['hospital_id', 'voucher_no']);
        });

        Schema::create('payroll_runs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('month', 7); // YYYY-MM
            $table->string('status')->default('draft'); // draft, finalized
            $table->unsignedSmallInteger('days_in_month');
            $table->decimal('gross', 14, 2)->default(0);
            $table->decimal('deductions', 14, 2)->default(0);
            $table->decimal('net', 14, 2)->default(0);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('finalized_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('finalized_at')->nullable();
            $table->timestamps();
            $table->unique(['hospital_id', 'month']);
        });

        Schema::create('payslips', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('payroll_run_id')->constrained()->cascadeOnDelete();
            $table->foreignId('employee_id')->constrained()->cascadeOnDelete();
            $table->string('slip_no');
            $table->string('month', 7);
            // attendance summary (frozen at generation)
            $table->unsignedSmallInteger('days_in_month');
            $table->decimal('payable_days', 5, 1);
            $table->unsignedSmallInteger('present_days')->default(0);
            $table->unsignedSmallInteger('late_days')->default(0);
            $table->unsignedSmallInteger('half_days')->default(0);
            $table->unsignedSmallInteger('absent_days')->default(0);
            $table->decimal('paid_leave_days', 5, 1)->default(0);
            $table->decimal('unpaid_leave_days', 5, 1)->default(0);
            $table->unsignedSmallInteger('not_employed_days')->default(0);
            // money
            $table->decimal('basic', 12, 2);
            $table->json('allowances')->nullable(); // [{name, amount}]
            $table->json('fixed_deductions')->nullable(); // [{name, amount}]
            $table->decimal('total_allowances', 12, 2)->default(0);
            $table->decimal('bonus', 12, 2)->default(0); // manual
            $table->decimal('gross', 12, 2);
            $table->decimal('attendance_deduction', 12, 2)->default(0);
            $table->decimal('late_deduction', 12, 2)->default(0);
            $table->decimal('advance_deduction', 12, 2)->default(0);
            $table->decimal('other_deduction', 12, 2)->default(0); // manual
            $table->decimal('total_deductions', 12, 2);
            $table->decimal('net', 12, 2);
            $table->string('remarks')->nullable();
            // payment
            $table->string('status')->default('unpaid'); // unpaid, paid
            $table->date('paid_date')->nullable();
            $table->string('payment_method')->nullable();
            $table->string('reference_no')->nullable();
            $table->foreignId('paid_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['payroll_run_id', 'employee_id']);
            $table->unique(['hospital_id', 'slip_no']);
            $table->index(['hospital_id', 'paid_date']);
        });
    }

    public function down(): void
    {
        foreach (['payslips', 'payroll_runs', 'employee_advances', 'leave_requests', 'leave_types', 'holidays',
            'attendances', 'employee_salary_components', 'employees', 'departments'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
