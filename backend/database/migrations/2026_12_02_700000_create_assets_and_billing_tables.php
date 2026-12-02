<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * 1) Hospital fixed assets: furniture, machines/equipment, IT, vehicles … with maintenance log and
 *    straight-line depreciation.
 * 2) Platform billing: plans, hospital subscription invoices and payments (super admin side, not tenant-scoped).
 */
return new class extends Migration
{
    public function up(): void
    {
        // ---------- assets (tenant) ----------
        Schema::create('asset_categories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('type')->default('other'); // furniture, equipment, it, vehicle, building, other
            $table->unsignedSmallInteger('useful_life_years')->default(5);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['hospital_id', 'name']);
        });

        Schema::create('assets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('asset_code');
            $table->string('name');
            $table->foreignId('asset_category_id')->constrained()->restrictOnDelete();
            $table->foreignId('department_id')->nullable()->constrained()->nullOnDelete();
            $table->string('location')->nullable();          // room / ward / floor
            $table->string('assigned_to')->nullable();       // person responsible
            $table->unsignedInteger('quantity')->default(1);
            $table->string('brand')->nullable();
            $table->string('model')->nullable();
            $table->string('serial_no')->nullable();
            $table->string('vendor')->nullable();
            $table->string('vendor_phone')->nullable();
            $table->string('invoice_no')->nullable();
            $table->date('purchase_date');
            $table->decimal('purchase_cost', 14, 2)->default(0); // total cost for the quantity
            $table->string('payment_method')->nullable();       // null = not a cash/bank purchase (donated, opening balance)
            $table->string('reference_no')->nullable();
            $table->unsignedSmallInteger('useful_life_years')->default(5);
            $table->decimal('salvage_value', 14, 2)->default(0);
            $table->date('warranty_until')->nullable();
            $table->date('amc_until')->nullable();               // annual maintenance contract
            $table->date('next_service_date')->nullable();
            $table->string('condition')->default('good');        // new, good, fair, poor
            $table->string('status')->default('in_use');         // in_use, in_store, under_maintenance, disposed
            $table->date('disposed_on')->nullable();
            $table->decimal('disposal_value', 14, 2)->nullable();
            $table->string('disposal_note')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['hospital_id', 'asset_code']);
            $table->index(['hospital_id', 'status']);
        });

        Schema::create('asset_maintenances', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('asset_id')->constrained()->cascadeOnDelete();
            $table->date('service_date');
            $table->string('type')->default('repair'); // preventive, repair, calibration, inspection
            $table->string('description');
            $table->string('vendor')->nullable();
            $table->decimal('cost', 12, 2)->default(0);
            $table->string('payment_method')->nullable();
            $table->string('reference_no')->nullable();
            $table->date('next_due_date')->nullable();
            $table->foreignId('expense_id')->nullable()->constrained()->nullOnDelete(); // cost booked in Expenses
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['hospital_id', 'service_date']);
        });

        // ---------- platform billing ----------
        Schema::create('plans', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->text('description')->nullable();
            $table->decimal('price', 12, 2)->default(0);           // per billing cycle
            $table->unsignedSmallInteger('billing_months')->default(1); // 1 = monthly, 12 = yearly
            $table->json('modules')->nullable();
            $table->unsignedInteger('max_doctors')->nullable();
            $table->unsignedInteger('max_patients')->nullable();
            $table->unsignedInteger('max_employees')->nullable();
            $table->unsignedInteger('max_users')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::table('hospitals', function (Blueprint $table) {
            $table->foreignId('plan_id')->nullable()->after('status')->constrained()->nullOnDelete();
            $table->decimal('billing_price', 12, 2)->nullable()->after('plan_id');       // agreed price per cycle
            $table->unsignedSmallInteger('billing_months')->default(1)->after('billing_price');
            $table->date('subscription_started_at')->nullable()->after('billing_months');
        });

        Schema::create('platform_invoices', function (Blueprint $table) {
            $table->id();
            $table->string('invoice_no')->unique();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('plan_id')->nullable()->constrained()->nullOnDelete();
            $table->date('invoice_date');
            $table->date('due_date');
            $table->date('period_from')->nullable();
            $table->date('period_to')->nullable(); // paid in full → subscription runs until this date
            $table->string('description');
            $table->decimal('amount', 12, 2);
            $table->decimal('discount', 12, 2)->default(0);
            $table->decimal('tax_percent', 5, 2)->default(0);
            $table->decimal('tax_amount', 12, 2)->default(0);
            $table->decimal('total', 12, 2);
            $table->decimal('paid_amount', 12, 2)->default(0);
            $table->string('status')->default('unpaid'); // unpaid, partial, paid, cancelled
            $table->timestamp('applied_at')->nullable();  // subscription extended
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['hospital_id', 'status']);
        });

        Schema::create('platform_payments', function (Blueprint $table) {
            $table->id();
            $table->string('receipt_no')->unique();
            $table->foreignId('platform_invoice_id')->constrained()->cascadeOnDelete();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->date('payment_date');
            $table->decimal('amount', 12, 2);
            $table->string('payment_method')->default('bank');
            $table->string('reference_no')->nullable();
            $table->string('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('platform_settings', function (Blueprint $table) {
            $table->string('key')->primary();
            $table->text('value')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('platform_settings');
        Schema::dropIfExists('platform_payments');
        Schema::dropIfExists('platform_invoices');
        Schema::table('hospitals', function (Blueprint $table) {
            $table->dropConstrainedForeignId('plan_id');
            $table->dropColumn(['billing_price', 'billing_months', 'subscription_started_at']);
        });
        Schema::dropIfExists('plans');
        Schema::dropIfExists('asset_maintenances');
        Schema::dropIfExists('assets');
        Schema::dropIfExists('asset_categories');
    }
};
